import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { matchCodex, openCodex } from '../src/chat/codex.mjs';

function tempDir(t) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'mc-codex-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function jsonlLine(record) {
  return `${JSON.stringify(record)}\n`;
}

function writeJsonl(file, records) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, records.map(jsonlLine).join(''));
}

function waitFor(check, timeout = 3000) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const tick = () => {
      const value = check();
      if (value) {
        resolve(value);
        return;
      }
      if (Date.now() - started > timeout) {
        reject(new Error('timed out waiting for change'));
        return;
      }
      setTimeout(tick, 20);
    };
    tick();
  });
}

const baseTime = Date.parse('2026-12-16T15:00:00.000Z');
const iso = (offset = 0) => new Date(baseTime + offset).toISOString();

function metaRecord({ cwd = '/work/demo', ts = baseTime, threadSource = 'user', source = 'cli' } = {}) {
  return {
    timestamp: iso(ts - baseTime),
    type: 'session_meta',
    payload: {
      session_id: 'sess-demo',
      id: 'sess-demo',
      timestamp: iso(ts - baseTime),
      cwd,
      originator: 'codex-tui',
      cli_version: '0.178.0',
      source,
      thread_source: threadSource,
    },
  };
}

function messageRecord(role, text, id, offset = 0, extra = {}) {
  return {
    timestamp: iso(offset),
    type: 'response_item',
    payload: {
      type: 'message',
      id,
      role,
      content: role === 'assistant'
        ? [{ type: 'output_text', text }]
        : [{ type: 'input_text', text }, ...(extra.images ? [{ type: 'input_image' }] : [])],
    },
  };
}

test('matchCodex uses open handles, then session metadata and refuses ambiguity', async (t) => {
  const root = tempDir(t);
  const sessionsDir = path.join(root, 'sessions');
  const startedAt = new Date(2026, 11, 16, 12, 0, 0).getTime();
  const folder = path.join(sessionsDir, '2026', '12', '16');
  const main = path.join(folder, 'rollout-main.jsonl');
  writeJsonl(main, [
    metaRecord({ cwd: '/work/alpha', ts: startedAt + 500 }),
    messageRecord('user', 'hello', 'u1', 600),
  ]);
  const subagent = path.join(folder, 'rollout-sub.jsonl');
  writeJsonl(subagent, [
    metaRecord({ cwd: '/work/alpha', ts: startedAt + 400, threadSource: 'guardian_review', source: { subagent: { other: 'guardian' } } }),
  ]);

  const found = await matchCodex({ terminal: { startedAt }, pid: null, cwd: '/work/alpha', sessionsDir });
  assert.equal(found.program, 'codex');
  assert.equal(found.sessionId, 'sess-demo');
  assert.equal(found.path, main);

  const wrongCwd = await matchCodex({ terminal: { startedAt }, pid: null, cwd: '/work/beta', sessionsDir });
  assert.equal(wrongCwd, null);

  const other = path.join(folder, 'rollout-second.jsonl');
  writeJsonl(other, [metaRecord({ cwd: '/work/alpha', ts: startedAt + 900 })]);
  const ambiguous = await matchCodex({ terminal: { startedAt }, pid: null, cwd: '/work/alpha', sessionsDir });
  assert.equal(ambiguous, null);
  fs.rmSync(other);

  // An open handle wins over metadata and cwd.
  const handle = fs.openSync(main, 'r');
  t.after(() => fs.closeSync(handle));
  const byHandle = await matchCodex({ terminal: { startedAt: 0 }, pid: process.pid, cwd: '/elsewhere', sessionsDir });
  assert.equal(byHandle.path, main);

  // Codex keeps its guardian's session open beside the conversation.
  const helper = fs.openSync(subagent, 'r');
  t.after(() => fs.closeSync(helper));
  const besideHelper = await matchCodex({ terminal: { startedAt: 0 }, pid: process.pid, cwd: '/elsewhere', sessionsDir });
  assert.equal(besideHelper.path, main);

  // With two conversations open, the one written to last is the current one.
  const newer = path.join(folder, 'rollout-newer.jsonl');
  writeJsonl(newer, [metaRecord({ cwd: '/work/alpha', ts: startedAt + 5000 })]);
  fs.utimesSync(main, new Date(startedAt), new Date(startedAt));
  const second = fs.openSync(newer, 'r');
  t.after(() => fs.closeSync(second));
  const latest = await matchCodex({ terminal: { startedAt: 0 }, pid: process.pid, cwd: '/elsewhere', sessionsDir });
  assert.equal(latest.path, newer);
});

test('matchCodex finds a conversation by its name, and reads /proc on Linux', async (t) => {
  const root = tempDir(t);
  const sessionsDir = path.join(root, 'sessions');
  const made = new Date(2026, 11, 10, 9, 0, 0).getTime();
  const hex = made.toString(16).padStart(12, '0');
  const id = `${hex.slice(0, 8)}-${hex.slice(8)}-7a02-8e04-297bf9c4600c`;
  const file = path.join(sessionsDir, '2026', '12', '10', `rollout-x-${id}.jsonl`);
  writeJsonl(file, [metaRecord({ cwd: '/work/alpha', ts: made })]);
  const index = path.join(root, 'session_index.jsonl');
  writeJsonl(index, [
    { id, thread_name: 'Old name' },
    { id, thread_name: 'Fix the gate' },
  ]);
  const look = (title, cwd = '/work/alpha') =>
    matchCodex({ pid: null, cwd, title, startedAt: made + 5 * 86400000, sessionsDir });

  // Resumed days later, so the start time says nothing.
  assert.equal((await look('Fix the gate | alpha')).path, file);
  assert.equal((await look('Fix the gate')).path, file);
  assert.equal(await look('Old name | alpha'), null);
  assert.equal(await look('Fix the gate | beta', '/work/beta'), null);

  const procDir = path.join(root, 'proc');
  fs.mkdirSync(path.join(procDir, '999999', 'fd'), { recursive: true });
  fs.symlinkSync(file, path.join(procDir, '999999', 'fd', '44'));
  fs.symlinkSync('/dev/null', path.join(procDir, '999999', 'fd', '0'));
  const open = await matchCodex({ pid: 999999, cwd: '/elsewhere', sessionsDir, procDir });
  assert.equal(open.path, file);
});

test('openCodex maps modern records, dedupes, clips and returns full items', async (t) => {
  const root = tempDir(t);
  const file = path.join(root, 'rollout.jsonl');
  const longAssistant = 'a'.repeat(4500);
  const longThinking = 't'.repeat(300);
  writeJsonl(file, [
    metaRecord(),
    messageRecord('developer', 'ignore developer', 'dev1', 1),
    messageRecord('user', 'first question', 'u1', 10, { images: true }),
    {
      timestamp: iso(11),
      type: 'event_msg',
      payload: { type: 'item_completed', item: { type: 'UserMessage', id: 'ev-u1', content: [{ type: 'text', text: 'first question' }] } },
    },
    messageRecord('assistant', 'answer one', 'a1', 20),
    messageRecord('assistant', longAssistant, 'a2', 25),
    {
      timestamp: iso(30),
      type: 'response_item',
      payload: { type: 'reasoning', id: 'r1', summary: [{ type: 'summary_text', text: longThinking }], encrypted_content: 'x' },
    },
    {
      timestamp: iso(40),
      type: 'response_item',
      payload: { type: 'custom_tool_call', id: 'ctc-1', call_id: 'call-1', status: 'completed', name: 'exec', input: 'tools.exec_command({cmd: "npm test"})' },
    },
    {
      timestamp: iso(45),
      type: 'event_msg',
      payload: { type: 'item_completed', item: { type: 'CommandExecution', id: 'exec-cmd', command: ['npm', 'test'], status: 'completed', exit_code: 0 } },
    },
    {
      timestamp: iso(50),
      type: 'response_item',
      payload: { type: 'custom_tool_call_output', id: 'ctco-1', call_id: 'call-1', output: [{ type: 'input_text', text: 'tests passed' }] },
    },
    {
      timestamp: iso(60),
      type: 'response_item',
      payload: { type: 'custom_tool_call', id: 'ctc-patch', call_id: 'call-patch', name: 'apply_patch', input: '*** Begin Patch\n*** Update File: src/store.mjs\n@@\n-old line\n+new line\n*** End Patch' },
    },
    {
      timestamp: iso(65),
      type: 'response_item',
      payload: { type: 'custom_tool_call_output', id: 'ctco-patch', call_id: 'call-patch', output: 'Done' },
    },
    {
      timestamp: iso(70),
      type: 'response_item',
      payload: { type: 'function_call', id: 'fc-1', call_id: 'call-2', name: 'shell', arguments: '{"command":["echo","hi"]}' },
    },
    {
      timestamp: iso(75),
      type: 'response_item',
      payload: { type: 'function_call_output', id: 'fco-1', call_id: 'call-2', output: 'hi' },
    },
    {
      timestamp: iso(80),
      type: 'event_msg',
      payload: {
        type: 'item_completed',
        item: {
          type: 'FileChange',
          id: 'exec-file-1',
          status: 'completed',
          changes: {
            'src/app.js': { type: 'update', unified_diff: '@@ -1 +1 @@\n-a\n+b' },
          },
        },
      },
    },
    { timestamp: iso(90), type: 'event_msg', payload: { type: 'turn_aborted', reason: 'interrupted' } },
    { timestamp: iso(95), type: 'event_msg', payload: { type: 'error', message: 'network dropped' } },
    {
      timestamp: iso(100),
      type: 'compacted',
      payload: { window_id: 'win-1', message: 'summary', replacement_history: [] },
    },
    {
      timestamp: iso(101),
      type: 'event_msg',
      payload: { type: 'item_completed', item: { type: 'ContextCompaction', id: 'cc-1' } },
    },
  ]);

  const events = [];
  const reader = await openCodex({ path: file }, { onItems: (items) => events.push(...items) });
  t.after(() => reader.close());
  const first = await reader.latest(60);
  assert.equal(first.more, false);
  const kinds = first.items.map((item) => item.kind);
  assert.deepEqual(kinds, [
    'user',
    'assistant',
    'assistant',
    'thinking',
    'tool',
    'tool',
    'tool',
    'tool',
    'notice',
    'notice',
    'notice',
  ]);

  const user = first.items[0];
  assert.equal(user.text, 'first question');
  assert.equal(user.images, 1);

  const clippedAssistant = first.items[2];
  assert.equal(clippedAssistant.clipped, true);
  assert.equal(clippedAssistant.text.length, 4000);
  const fullAssistant = await reader.item(clippedAssistant.id);
  assert.equal(fullAssistant.clipped, false);
  assert.equal(fullAssistant.text.length, 4500);

  const thinking = first.items[3];
  assert.equal(thinking.kind, 'thinking');
  assert.equal(thinking.clipped, true);
  assert.equal(thinking.text.length, 240);
  assert.equal((await reader.item(thinking.id)).text.length, 300);

  const execTool = first.items[4];
  assert.equal(execTool.tool.title, 'Ran npm test');
  assert.equal(execTool.tool.status, 'ok');
  assert.equal('detail' in execTool.tool, false);
  const execFull = await reader.item(execTool.id);
  assert.equal(execFull.tool.detail.input, 'tools.exec_command({cmd: "npm test"})');
  assert.equal(execFull.tool.detail.output, 'tests passed');

  const patchTool = first.items[5];
  assert.equal(patchTool.tool.title, 'Edited store.mjs');
  assert.equal(patchTool.tool.status, 'ok');
  assert.equal(patchTool.tool.added, 1);
  assert.equal(patchTool.tool.removed, 1);
  const patchFull = await reader.item(patchTool.id);
  assert.equal(patchFull.tool.added, 1);
  assert.equal(patchFull.tool.removed, 1);
  assert.match(patchFull.tool.detail.diff, /--- a\/src\/store\.mjs/);
  assert.match(patchFull.tool.detail.diff, /\+new line/);

  const shellTool = first.items[6];
  assert.equal(shellTool.tool.title, 'Ran echo hi');
  assert.equal(shellTool.tool.status, 'ok');

  const fileChange = first.items[7];
  assert.equal(fileChange.tool.title, 'Edited app.js');
  assert.equal(fileChange.tool.status, 'ok');
  assert.equal(fileChange.tool.added, 1);
  assert.equal(fileChange.tool.removed, 1);
  const fileChangeFull = await reader.item(fileChange.id);
  assert.equal(fileChangeFull.tool.added, 1);
  assert.equal(fileChangeFull.tool.removed, 1);
  assert.match(fileChangeFull.tool.detail.diff, /--- a\/src\/app\.js/);
  assert.match(fileChangeFull.tool.detail.diff, /\+b/);

  assert.equal(first.items[8].text, 'Interrupted');
  assert.equal(first.items[9].text, 'network dropped');
  assert.equal(first.items[10].text, 'Conversation compacted');

  assert.equal(events.length, 0);

  // Stable ids across a fresh open.
  const again = await openCodex({ path: file });
  t.after(() => again.close());
  const second = await again.latest(60);
  assert.deepEqual(second.items.map((item) => item.id), first.items.map((item) => item.id));
});

test('openCodex drops duplicate legacy messages and follows updates', async (t) => {
  const root = tempDir(t);
  const file = path.join(root, 'legacy.jsonl');
  writeJsonl(file, [
    metaRecord(),
    messageRecord('user', 'hello', 'u-legacy', 10),
    { timestamp: iso(11), type: 'event_msg', payload: { type: 'user_message', message: 'hello' } },
    messageRecord('assistant', 'hi', 'a-legacy', 20),
    { timestamp: iso(21), type: 'event_msg', payload: { type: 'agent_message', message: 'hi' } },
    { timestamp: iso(22), type: 'event_msg', payload: { type: 'agent_reasoning', text: 'a thought' } },
    messageRecord('assistant', 'second', 'a-second', 30),
  ]);

  const pushed = [];
  const reader = await openCodex({ path: file }, { onItems: (items) => pushed.push(...items) });
  t.after(() => reader.close());
  const initial = await reader.latest(60);
  assert.deepEqual(initial.items.map((item) => [item.kind, item.text]), [
    ['user', 'hello'],
    ['assistant', 'hi'],
    ['thinking', 'a thought'],
    ['assistant', 'second'],
  ]);

  fs.appendFileSync(file, jsonlLine(messageRecord('user', 'live question', 'u-live', 40)));
  await waitFor(() => pushed.find((item) => item.text === 'live question'));
  const after = await reader.latest(60);
  assert.equal(after.items.at(-1).text, 'live question');

  fs.appendFileSync(file, jsonlLine(messageRecord('assistant', 'live answer', 'a-live', 50)));
  await waitFor(() => pushed.find((item) => item.text === 'live answer'));
  assert.equal((await reader.latest(60)).items.at(-1).text, 'live answer');
});

test('openCodex pages older from the end without loading the whole file first', async (t) => {
  const root = tempDir(t);
  const file = path.join(root, 'big.jsonl');
  const before = [
    messageRecord('user', 'old one', 'u-old-1', 10),
    messageRecord('assistant', 'old two', 'a-old-2', 20),
    messageRecord('user', 'old three', 'u-old-3', 30),
    messageRecord('assistant', 'old four', 'a-old-4', 40),
  ];
  const huge = messageRecord('developer', 'x'.repeat(600 * 1024), 'dev-huge', 50);
  const after = [
    messageRecord('user', 'new one', 'u-new-1', 60),
    messageRecord('assistant', 'new two', 'a-new-2', 70),
    messageRecord('user', 'new three', 'u-new-3', 80),
  ];
  writeJsonl(file, [...before, huge, ...after]);

  const reader = await openCodex({ path: file });
  t.after(() => reader.close());
  const latest = await reader.latest(2);
  assert.deepEqual(latest.items.map((item) => item.text), ['new two', 'new three']);
  assert.equal(latest.more, true);

  const older = await reader.older(latest.items[0].id, 2);
  assert.deepEqual(older.items.map((item) => item.text), ['old four', 'new one']);
  assert.equal(older.more, true);

  const olderMore = await reader.older(older.items[0].id, 2);
  assert.deepEqual(olderMore.items.map((item) => item.text), ['old two', 'old three']);
  assert.equal(olderMore.more, true);

  const oldest = await reader.older(olderMore.items[0].id, 2);
  assert.deepEqual(oldest.items.map((item) => item.text), ['old one']);
  assert.equal(oldest.more, false);
});

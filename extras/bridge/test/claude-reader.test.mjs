import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { matchClaude, openClaude } from '../src/chat/claude.mjs';

const execFileAsync = promisify(execFile);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(check, timeout = 3000) {
  const started = Date.now();
  for (;;) {
    const value = await check();
    if (value) return value;
    if (Date.now() - started > timeout) throw new Error('timed out waiting for condition');
    await sleep(20);
  }
}

async function procStart(pid) {
  const { stdout } = await execFileAsync('ps', ['-p', String(pid), '-o', 'lstart='], {
    env: { ...process.env, TZ: 'UTC' },
  });
  return stdout.replace(/\s+/g, ' ').trim();
}

async function setup(t, { sessionId = 'session-1', cwd = '/tmp/project' } = {}) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'mc-claude-'));
  const sessionsDir = path.join(root, 'sessions');
  const projectsDir = path.join(root, 'projects');
  const projectDir = path.join(projectsDir, cwd.replace(/[^A-Za-z0-9-]/g, '-'));
  await fs.mkdir(sessionsDir, { recursive: true });
  await fs.mkdir(projectDir, { recursive: true });
  const child = spawn('sleep', ['30']);
  t.after(() => {
    child.kill();
  });
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const pid = child.pid;
  const start = await procStart(pid);
  const sessionFile = path.join(sessionsDir, `${pid}.json`);
  await fs.writeFile(sessionFile, JSON.stringify({ pid, sessionId, cwd, procStart: start }));
  const transcript = path.join(projectDir, `${sessionId}.jsonl`);
  return { root, sessionsDir, projectsDir, projectDir, pid, start, sessionFile, transcript, sessionId, cwd };
}

async function writeRecords(file, records, { append = false } = {}) {
  const text = records.map((record) => JSON.stringify(record)).join('\n') + '\n';
  if (append) await fs.appendFile(file, text);
  else await fs.writeFile(file, text);
}

function user(uuid, content, extra = {}) {
  return {
    type: 'user',
    uuid,
    timestamp: '2026-12-16T10:00:00.000Z',
    ...extra,
    message: { role: 'user', content },
  };
}

function assistant(uuid, content, extra = {}) {
  return {
    type: 'assistant',
    uuid,
    timestamp: '2026-12-16T10:00:00.000Z',
    ...extra,
    message: { role: 'assistant', model: 'claude', content },
  };
}

function resultRecord(uuid, toolUseId, content, extra = {}) {
  return user(
    uuid,
    [{ type: 'tool_result', tool_use_id: toolUseId, content, ...(extra.isError ? { is_error: true } : {}) }],
    extra,
  );
}

test('matchClaude checks the process start, cwd and transcript', async (t) => {
  const env = await setup(t);
  await writeRecords(env.transcript, [user('u1', 'hello')]);

  const source = await matchClaude({
    pid: env.pid,
    cwd: env.cwd,
    sessionsDir: env.sessionsDir,
    projectsDir: env.projectsDir,
  });
  assert.equal(source.program, 'claude');
  assert.equal(source.sessionId, env.sessionId);
  assert.equal(source.path, env.transcript);

  const wrongStart = await matchClaude({
    pid: env.pid,
    cwd: env.cwd,
    sessionsDir: env.sessionsDir,
    projectsDir: env.projectsDir,
  });
  assert.ok(wrongStart);

  await fs.writeFile(
    env.sessionFile,
    JSON.stringify({ pid: env.pid, sessionId: env.sessionId, cwd: env.cwd, procStart: 'Mon Jan 1 00:00:00 2001' }),
  );
  assert.equal(
    await matchClaude({ pid: env.pid, cwd: env.cwd, sessionsDir: env.sessionsDir, projectsDir: env.projectsDir }),
    null,
  );

  await fs.writeFile(
    env.sessionFile,
    JSON.stringify({ pid: env.pid, sessionId: env.sessionId, cwd: env.cwd, procStart: env.start }),
  );
  assert.equal(
    await matchClaude({
      pid: env.pid,
      cwd: '/somewhere/else',
      sessionsDir: env.sessionsDir,
      projectsDir: env.projectsDir,
    }),
    null,
  );
  assert.equal(
    await matchClaude({
      pid: env.pid + 100000,
      cwd: env.cwd,
      sessionsDir: env.sessionsDir,
      projectsDir: env.projectsDir,
    }),
    null,
  );
});

test('matchClaude returns null when the transcript is missing', async (t) => {
  const env = await setup(t);
  assert.equal(
    await matchClaude({
      pid: env.pid,
      cwd: env.cwd,
      sessionsDir: env.sessionsDir,
      projectsDir: env.projectsDir,
    }),
    null,
  );
});

test('maps text, thinking, tools, diffs, questions, images and notices', async (t) => {
  const env = await setup(t);
  const longText = 'a'.repeat(4300);
  const longThinking = 't'.repeat(300);
  const records = [
    { type: 'custom-title', sessionId: env.sessionId },
    user('u1', 'Hello there'),
    user('u2', '<command-name>/plan</command-name>'),
    user('u3', '<command-name>/clear</command-name><command-args>now</command-args>'),
    user('u4', '<bash-input>ls -la</bash-input>'),
    user('u5', '<local-command-stdout>hidden output</local-command-stdout>'),
    user('u6', '<task-notification>hidden</task-notification>'),
    user('u7', [
      { type: 'text', text: 'look at this' },
      { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'AA==' } },
      { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'AA==' } },
    ]),
    user('u8', 'secret', { isMeta: true }),
    user('u9', 'summary', { isCompactSummary: true }),
    user('u10', 'side', { isSidechain: true }),
    user('u11', '<hc from="t5n" reach="x">\nDo the thing\n</hc>'),
    user('u12', '[Request interrupted by user for tool use]'),
    {
      type: 'attachment',
      uuid: 'att1',
      timestamp: '2026-12-16T10:00:05.000Z',
      attachment: { type: 'queued_command', commandMode: 'prompt', prompt: 'sent while working' },
    },
    {
      type: 'attachment',
      uuid: 'att2',
      timestamp: '2026-12-16T10:00:06.000Z',
      attachment: { type: 'queued_command', commandMode: 'task-notification', prompt: 'ignored' },
    },
    {
      type: 'attachment',
      uuid: 'att3',
      timestamp: '2026-12-16T10:00:06.000Z',
      attachment: { type: 'file', filename: 'x.txt', content: 'ignored' },
    },
    assistant('a1', [
      { type: 'thinking', thinking: longThinking },
      { type: 'text', text: longText },
      { type: 'tool_use', id: 'tool-read', name: 'Read', input: { file_path: '/tmp/project/store.mjs' } },
      { type: 'tool_use', id: 'tool-edit', name: 'Edit', input: { file_path: '/tmp/project/store.mjs', old_string: 'a\nb\nc\nd\ne\nf\ng\nh', new_string: 'a\nb\nX\nd\ne\nf\ng\nh' } },
      { type: 'tool_use', id: 'tool-write', name: 'Write', input: { file_path: '/tmp/project/new.mjs', content: 'hi' } },
      { type: 'tool_use', id: 'tool-bash', name: 'Bash', input: { command: 'npm test' } },
      { type: 'tool_use', id: 'tool-grep', name: 'Grep', input: { pattern: 'needle' } },
      { type: 'tool_use', id: 'tool-glob', name: 'Glob', input: { pattern: '**/*.mjs' } },
      { type: 'tool_use', id: 'tool-agent', name: 'Agent', input: { description: 'explore docs' } },
      { type: 'tool_use', id: 'tool-task', name: 'Task', input: { description: 'check tests' } },
      { type: 'tool_use', id: 'tool-webfetch', name: 'WebFetch', input: { url: 'https://example.com/a/b?x=1' } },
      { type: 'tool_use', id: 'tool-websearch', name: 'WebSearch', input: { query: 'claude jsonl' } },
      { type: 'tool_use', id: 'tool-todo', name: 'TodoWrite', input: { todos: [{ status: 'completed' }, { status: 'pending' }] } },
      { type: 'tool_use', id: 'tool-mcp', name: 'mcp__kanban__add_note', input: { card: 'MC-1', body: 'note' } },
      { type: 'tool_use', id: 'tool-question', name: 'AskUserQuestion', input: { questions: [
        { header: 'Pick', question: 'Which?', multiSelect: false, options: [{ label: 'A', description: 'aa' }, { label: 'B', description: 'bb' }] },
        { header: 'Many', question: 'Which ones?', multiSelect: true, options: [{ label: 'X', description: '' }, { label: 'Y', description: '' }] },
      ] } },
    ]),
    user('u13', [
      { type: 'tool_result', tool_use_id: 'tool-read', content: 'file body' },
      { type: 'tool_result', tool_use_id: 'tool-edit', content: 'updated' },
      { type: 'tool_result', tool_use_id: 'tool-bash', content: [{ type: 'text', text: 'ok' }, { type: 'image', text: '' }], is_error: true },
    ], { toolUseResult: { answers: { 'Which?': 'B', 'Which ones?': ['X', 'Y'] } } }),
    resultRecord('u14', 'tool-question', 'answered', { toolUseResult: { answers: { 'Which?': 'B', 'Which ones?': ['X', 'Y'] } } }),
    { type: 'system', uuid: 'sys1', timestamp: '2026-12-16T10:00:03.000Z', subtype: 'compact_boundary', compactMetadata: { preTokens: 120000, postTokens: 30000 } },
    { type: 'system', uuid: 'sys2', timestamp: '2026-12-16T10:00:03.000Z', subtype: 'api_error', error: { message: 'API Error: overloaded' }, retryAttempt: 2, maxRetries: 10 },
    assistant('a2', [{ type: 'text', text: 'API Error: bad key' }], { isApiErrorMessage: true, error: 'bad' }),
    assistant('side-a', [{ type: 'text', text: 'helper' }], { isSidechain: true }),
  ];
  await writeRecords(env.transcript, records);

  const reader = await openClaude(
    { program: 'claude', sessionId: env.sessionId, path: env.transcript },
    {},
  );
  t.after(() => reader.close());
  const { items, more } = await reader.latest(200);
  assert.equal(more, false);

  const byKind = (kind) => items.filter((item) => item.kind === kind);
  const userTexts = byKind('user').map((item) => item.text);
  assert.deepEqual(userTexts.slice(0, 4), ['Hello there', '/plan', '/clear now', '!ls -la']);
  assert.ok(userTexts.includes('look at this'));
  assert.ok(userTexts.includes('sent while working'));
  assert.ok(!userTexts.some((text) => text.includes('hidden') || text.includes('ignored') || text.includes('secret') || text.includes('summary') || text.includes('side')));

  const imageItem = byKind('user').find((item) => item.text === 'look at this');
  assert.equal(imageItem.images, 2);

  const agent = byKind('agent')[0];
  assert.equal(agent.from, 't5n');
  assert.equal(agent.text, 'Do the thing');

  const thinking = byKind('thinking')[0];
  assert.equal(thinking.text.length, 240);
  assert.equal(thinking.clipped, true);
  assert.equal((await reader.item(thinking.id)).text.length, 300);
  assert.equal((await reader.item(thinking.id)).clipped, false);

  const assistantText = byKind('assistant').find((item) => item.text.startsWith('aaaa'));
  assert.equal(assistantText.text.length, 4000);
  assert.equal(assistantText.clipped, true);
  const fullAssistant = await reader.item(assistantText.id);
  assert.equal(fullAssistant.text.length, 4300);
  assert.equal(fullAssistant.clipped, false);

  const toolItems = byKind('tool');
  const toolByTitle = new Map(toolItems.map((item) => [item.tool.title, item]));
  assert.equal(toolByTitle.get('Read store.mjs').tool.status, 'ok');
  assert.equal(toolByTitle.get('Edited store.mjs').tool.status, 'ok');
  assert.equal(toolByTitle.get('Wrote new.mjs').tool.status, 'running');
  assert.equal(toolByTitle.get('Ran npm test').tool.status, 'error');
  assert.equal(toolByTitle.get('Ran npm test').images, 1);
  assert.equal(toolByTitle.get('Searched for needle').tool.title, 'Searched for needle');
  assert.equal(toolByTitle.get('Searched files **/*.mjs').tool.title, 'Searched files **/*.mjs');
  assert.equal(toolByTitle.get('Started agent: explore docs').tool.status, 'running');
  assert.equal(toolByTitle.get('Started agent: check tests').tool.name, 'Task');
  assert.equal(toolByTitle.get('Fetched example.com/a/b').tool.status, 'running');
  assert.equal(toolByTitle.get('Searched the web for claude jsonl').tool.status, 'running');
  assert.equal(toolByTitle.get('Updated todo list (1/2)').tool.status, 'running');
  assert.equal(toolByTitle.get('Kanban: add note').tool.status, 'running');
  for (const item of toolItems) assert.equal('detail' in item.tool, false);

  const edit = toolByTitle.get('Edited store.mjs');
  assert.equal(edit.tool.added, 1);
  assert.equal(edit.tool.removed, 1);
  const editFull = await reader.item(edit.id);
  assert.equal(editFull.tool.added, 1);
  assert.equal(editFull.tool.removed, 1);
  assert.match(editFull.tool.detail.diff, /^--- /);
  assert.match(editFull.tool.detail.diff, /^\+\+\+ /m);
  assert.match(editFull.tool.detail.diff, /^@@ /m);
  assert.match(editFull.tool.detail.diff, /^-c$/m);
  assert.match(editFull.tool.detail.diff, /^\+X$/m);
  assert.equal(editFull.tool.detail.output, 'updated');

  const readFull = await reader.item(toolByTitle.get('Read store.mjs').id);
  assert.equal(readFull.tool.detail.input.includes('store.mjs'), true);
  assert.equal(readFull.tool.detail.output, 'file body');

  const question = byKind('question')[0];
  assert.equal(question.question.questions.length, 2);
  assert.deepEqual(question.question.questions[0], {
    id: 'q0',
    header: 'Pick',
    text: 'Which?',
    multi: false,
    options: [
      { label: 'A', description: 'aa' },
      { label: 'B', description: 'bb' },
    ],
  });
  assert.equal(question.question.questions[1].multi, true);
  assert.deepEqual(question.question.answers, { q0: 'B', q1: ['X', 'Y'] });
  const questionFull = await reader.item(question.id);
  assert.deepEqual(questionFull.question.answers, { q0: 'B', q1: ['X', 'Y'] });

  const notices = byKind('notice').map((item) => item.text);
  assert.ok(notices.some((text) => text === 'Compacted context from 120,000 to 30,000 tokens'));
  assert.ok(notices.some((text) => text === 'Interrupted tool use'));
  assert.ok(notices.some((text) => text === 'API Error: overloaded (retry 2/10)'));
  assert.ok(notices.some((text) => text === 'API Error: bad key'));
});

test('follows live records and pairs a later tool result by id', async (t) => {
  const env = await setup(t);
  await writeRecords(env.transcript, [user('u1', 'start')]);
  const updates = [];
  const reader = await openClaude(
    { program: 'claude', sessionId: env.sessionId, path: env.transcript },
    { onItems: (list) => updates.push(...list), interval: 20 },
  );
  t.after(() => reader.close());
  const first = await reader.latest(10);
  const startId = first.items[0].id;

  await writeRecords(env.transcript, [
    assistant('a1', [{ type: 'tool_use', id: 't1', name: 'Bash', input: { command: 'sleep 1' } }]),
  ], { append: true });
  await waitFor(() => updates.find((item) => item.kind === 'tool'));
  const running = updates.find((item) => item.kind === 'tool');
  assert.equal(running.tool.status, 'running');

  await writeRecords(env.transcript, [resultRecord('u2', 't1', 'done')], { append: true });
  await waitFor(() => updates.find((item) => item.kind === 'tool' && item.tool.status === 'ok'));
  const finished = updates.find((item) => item.kind === 'tool' && item.tool.status === 'ok');
  assert.equal(finished.id, running.id);

  const all = await reader.latest(10);
  assert.deepEqual(all.items.map((item) => item.kind), ['user', 'tool']);
  assert.equal(all.items[0].id, startId);
  assert.equal((await reader.item(finished.id)).tool.detail.output, 'done');

  await writeRecords(env.transcript, [
    assistant('a2', [
      { type: 'tool_use', id: 'w1', name: 'Write', input: { file_path: '/tmp/project/new.mjs', content: 'a\nb\n' } },
    ]),
  ], { append: true });
  await waitFor(() => updates.find((item) => item.kind === 'tool' && item.tool.name === 'Write'));
  const runningWrite = updates.find((item) => item.kind === 'tool' && item.tool.name === 'Write');
  assert.equal('added' in runningWrite.tool, false);
  assert.equal('removed' in runningWrite.tool, false);

  await writeRecords(env.transcript, [
    resultRecord('u3', 'w1', 'File created successfully at: /tmp/project/new.mjs', {
      toolUseResult: { type: 'create', originalFile: null },
    }),
  ], { append: true });
  await waitFor(() =>
    updates.find((item) => item.kind === 'tool' && item.tool.name === 'Write' && item.tool.status === 'ok'),
  );
  const finishedWrite = updates.find(
    (item) => item.kind === 'tool' && item.tool.name === 'Write' && item.tool.status === 'ok',
  );
  assert.equal(finishedWrite.id, runningWrite.id);
  assert.equal(finishedWrite.tool.added, 2);
  assert.equal(finishedWrite.tool.removed, 0);
  const fullWrite = await reader.item(finishedWrite.id);
  assert.equal(fullWrite.tool.added, 2);
  assert.equal(fullWrite.tool.removed, 0);
});

test('counts added and removed lines for edits and new writes', async (t) => {
  const env = await setup(t);
  const records = [
    assistant('a1', [
      {
        type: 'tool_use',
        id: 'edit-1',
        name: 'Edit',
        input: { file_path: '/tmp/project/store.mjs', old_string: 'a\nb\nc', new_string: 'a\nB\nC\nd' },
      },
      {
        type: 'tool_use',
        id: 'multi-1',
        name: 'MultiEdit',
        input: {
          file_path: '/tmp/project/store.mjs',
          edits: [
            { old_string: 'a\nb', new_string: 'a\nB' },
            { old_string: 'x\ny\nz', new_string: 'x' },
          ],
        },
      },
      {
        type: 'tool_use',
        id: 'write-new',
        name: 'Write',
        input: { file_path: '/tmp/project/create.mjs', content: 'one\ntwo\nthree\n' },
      },
      {
        type: 'tool_use',
        id: 'write-update',
        name: 'Write',
        input: { file_path: '/tmp/project/updated.mjs', content: 'x\ny' },
      },
      {
        type: 'tool_use',
        id: 'write-unknown',
        name: 'Write',
        input: { file_path: '/tmp/project/unknown.mjs', content: 'z' },
      },
      {
        type: 'tool_use',
        id: 'write-legacy',
        name: 'Write',
        input: { file_path: '/tmp/project/legacy.mjs', content: 'a\nb' },
      },
      {
        type: 'tool_use',
        id: 'write-empty',
        name: 'Write',
        input: { file_path: '/tmp/project/empty.mjs', content: '' },
      },
    ]),
    resultRecord('r-edit', 'edit-1', 'updated'),
    resultRecord('r-multi', 'multi-1', 'updated'),
    resultRecord('r-new', 'write-new', 'File created successfully at: /tmp/project/create.mjs', {
      toolUseResult: { type: 'create', originalFile: null },
    }),
    resultRecord('r-update', 'write-update', 'The file /tmp/project/updated.mjs has been updated successfully.', {
      toolUseResult: { type: 'update', originalFile: 'old' },
    }),
    resultRecord('r-unknown', 'write-unknown', 'done'),
    resultRecord('r-legacy', 'write-legacy', 'File created successfully at: /tmp/project/legacy.mjs'),
    resultRecord('r-empty', 'write-empty', 'File created successfully at: /tmp/project/empty.mjs', {
      toolUseResult: { type: 'create', originalFile: null },
    }),
  ];
  await writeRecords(env.transcript, records);

  const reader = await openClaude({ program: 'claude', sessionId: env.sessionId, path: env.transcript }, {});
  t.after(() => reader.close());
  const { items } = await reader.latest(100);
  const tools = items.filter((item) => item.kind === 'tool');
  const byName = (title) => tools.find((item) => item.tool.title === title);

  const edit = byName('Edited store.mjs');
  const multi = tools.find((item) => item.tool.name === 'MultiEdit');
  const writeNew = byName('Wrote create.mjs');
  const writeUpdate = byName('Wrote updated.mjs');
  const writeUnknown = byName('Wrote unknown.mjs');
  const writeLegacy = byName('Wrote legacy.mjs');
  const writeEmpty = byName('Wrote empty.mjs');

  assert.equal(edit.tool.added, 3);
  assert.equal(edit.tool.removed, 2);
  assert.equal(multi.tool.added, 1);
  assert.equal(multi.tool.removed, 3);
  assert.equal(writeNew.tool.added, 3);
  assert.equal(writeNew.tool.removed, 0);
  assert.equal('added' in writeUpdate.tool, false);
  assert.equal('removed' in writeUpdate.tool, false);
  assert.equal('added' in writeUnknown.tool, false);
  assert.equal('removed' in writeUnknown.tool, false);
  assert.equal(writeLegacy.tool.added, 2);
  assert.equal(writeLegacy.tool.removed, 0);
  assert.equal(writeEmpty.tool.added, 0);
  assert.equal(writeEmpty.tool.removed, 0);

  for (const item of [edit, multi, writeNew]) {
    const full = await reader.item(item.id);
    assert.equal(full.tool.added, item.tool.added);
    assert.equal(full.tool.removed, item.tool.removed);
  }
  const multiFull = await reader.item(multi.id);
  assert.match(multiFull.tool.detail.diff, /^--- /);
});

test('switches files when the session id changes and adds a notice', async (t) => {
  const env = await setup(t);
  await writeRecords(env.transcript, [user('u1', 'old session')]);
  const updates = [];
  const reader = await openClaude(
    { program: 'claude', sessionId: env.sessionId, path: env.transcript, sessionsFile: env.sessionFile, projectsDir: env.projectsDir },
    { onItems: (list) => updates.push(...list), interval: 20 },
  );
  t.after(() => reader.close());
  await reader.latest(10);

  const newId = 'session-2';
  const newTranscript = path.join(env.projectDir, `${newId}.jsonl`);
  await writeRecords(newTranscript, [user('u2', 'new session')]);
  await fs.writeFile(
    env.sessionFile,
    JSON.stringify({ pid: env.pid, sessionId: newId, cwd: env.cwd, procStart: env.start }),
  );

  await waitFor(() => updates.some((item) => item.kind === 'notice' && item.text === 'Session changed.'));
  await waitFor(() => updates.some((item) => item.kind === 'user' && item.text === 'new session'));
  const noticeIndex = updates.findIndex((item) => item.kind === 'notice' && item.text === 'Session changed.');
  const newIndex = updates.findIndex((item) => item.kind === 'user' && item.text === 'new session');
  assert.ok(noticeIndex < newIndex);

  const latest = await reader.latest(20);
  assert.deepEqual(latest.items.map((item) => item.text ?? item.kind), ['old session', 'Session changed.', 'new session']);

  await writeRecords(newTranscript, [user('u3', 'after switch')], { append: true });
  await waitFor(() => updates.some((item) => item.text === 'after switch'));
});

test('pages backwards through a large file and keeps stable ids', async (t) => {
  const env = await setup(t);
  const records = [];
  for (let i = 0; i < 400; i++) {
    records.push(user(`u${i}`, `message ${i} ${'x'.repeat(300)}`));
    records.push(assistant(`a${i}`, [
      { type: 'tool_use', id: `t${i}`, name: 'Bash', input: { command: `echo ${i}` } },
    ]));
    records.push(resultRecord(`r${i}`, `t${i}`, `output ${i} ${'y'.repeat(300)}`));
  }
  await writeRecords(env.transcript, records);

  const reader = await openClaude({ program: 'claude', sessionId: env.sessionId, path: env.transcript }, {});
  t.after(() => reader.close());
  const first = await reader.latest(6);
  assert.equal(first.items.length, 6);
  assert.equal(first.more, true);

  let older = await reader.older(first.items[0].id, 5);
  assert.equal(older.items.length, 5);
  assert.equal(older.more, true);
  let all = [...older.items, ...first.items];
  let guard = 0;
  while (older.more && guard++ < 500) {
    older = await reader.older(all[0].id, 90);
    assert.ok(older.items.length > 0);
    all = [...older.items, ...all];
  }
  assert.equal(all.length, 800);
  assert.equal(all[0].text.startsWith('message 0 '), true);
  assert.equal(all.filter((item) => item.kind === 'tool').every((item) => item.tool.status === 'ok'), true);
  const lastTool = all.at(-1);
  assert.equal((await reader.item(lastTool.id)).tool.detail.output.startsWith('output 399 '), true);

  const readerAgain = await openClaude({ program: 'claude', sessionId: env.sessionId, path: env.transcript }, {});
  t.after(() => readerAgain.close());
  const again = await readerAgain.latest(800);
  assert.deepEqual(again.items.map((item) => item.id), all.map((item) => item.id));

  let item = await reader.older('missing-id', 5);
  assert.deepEqual(item, { items: [], more: false });
  assert.equal(await reader.item('missing-id'), null);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { matchOpencode, openOpencode } from '../src/chat/opencode.mjs';

function tempDir(t) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'mc-opencode-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function createDb(file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL');
  db.exec(`
    CREATE TABLE session_v2 (
      id TEXT PRIMARY KEY,
      project_id TEXT,
      parent_id TEXT,
      fork_session_id TEXT,
      directory TEXT NOT NULL,
      title TEXT,
      version TEXT,
      time_created INTEGER NOT NULL,
      time_updated INTEGER NOT NULL
    );
    CREATE TABLE session_message (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      type TEXT NOT NULL,
      seq INTEGER NOT NULL,
      time_created INTEGER NOT NULL,
      time_updated INTEGER NOT NULL,
      data TEXT NOT NULL
    );
    CREATE TABLE session_part (
      message_id TEXT NOT NULL,
      session_id TEXT NOT NULL,
      ordinal INTEGER NOT NULL,
      type TEXT NOT NULL,
      call_id TEXT,
      time_created INTEGER NOT NULL,
      time_updated INTEGER NOT NULL,
      data TEXT NOT NULL,
      PRIMARY KEY (message_id, ordinal)
    );
  `);
  return db;
}

function insertSession(db, row) {
  db.prepare(`
    INSERT INTO session_v2 (id, project_id, parent_id, fork_session_id, directory, title, version, time_created, time_updated)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    row.id,
    row.projectId ?? 'proj',
    row.parentId ?? null,
    row.forkSessionId ?? null,
    row.directory,
    row.title ?? '',
    '2.5.1',
    row.time_created,
    row.time_updated ?? row.time_created,
  );
}

function insertMessage(db, { id, sessionId, type, seq, time, data }) {
  db.prepare(`
    INSERT INTO session_message (id, session_id, type, seq, time_created, time_updated, data)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(id, sessionId, type, seq, time, time, JSON.stringify(data));
}

function insertPart(db, { messageId, sessionId, ordinal, type, time, data }) {
  db.prepare(`
    INSERT INTO session_part (message_id, session_id, ordinal, type, call_id, time_created, time_updated, data)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(messageId, sessionId, ordinal, type, null, time, time, JSON.stringify(data));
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

test('matchOpencode matches by process time, cwd and refuses ambiguity', async (t) => {
  const root = tempDir(t);
  const dbPath = path.join(root, '.local/share/opencode/opencode.db');
  const db = createDb(dbPath);
  t.after(() => db.close());
  const startedAt = Date.parse('2026-12-16T15:00:00.000Z');
  insertSession(db, { id: 'ses-a', directory: '/work/a', time_created: startedAt + 2500 });
  insertSession(db, { id: 'ses-b', directory: '/work/b', time_created: startedAt + 2500 });
  insertSession(db, { id: 'ses-child', directory: '/work/a', parentId: 'ses-a', time_created: startedAt + 2550 });
  insertSession(db, { id: 'ses-old', directory: '/work/a', time_created: startedAt - 60_000 });

  const found = await matchOpencode({
    terminal: { startedAt },
    pid: null,
    cwd: '/work/a',
    dbPath,
  });
  assert.equal(found.program, 'opencode');
  assert.equal(found.sessionId, 'ses-a');
  assert.equal(found.db, dbPath);
  assert.equal(found.path, dbPath);

  const other = await matchOpencode({ terminal: { startedAt }, pid: null, cwd: '/work/none', dbPath });
  assert.equal(other, null);

  insertSession(db, { id: 'ses-ambiguous', directory: '/work/a', time_created: startedAt + 2600 });
  const ambiguous = await matchOpencode({ terminal: { startedAt }, pid: null, cwd: '/work/a', dbPath });
  assert.equal(ambiguous, null);
});

test('matchOpencode uses terminal titles across sessions in one folder', async (t) => {
  const root = tempDir(t);
  const dbPath = path.join(root, '.local/share/opencode/opencode.db');
  const db = createDb(dbPath);
  t.after(() => db.close());
  const startedAt = Date.parse('2026-12-16T15:00:00.000Z');
  const cwd = '/work/shared';
  insertSession(db, { id: 'ses-1', directory: cwd, title: 'First task', time_created: startedAt + 2500 });
  insertSession(db, { id: 'ses-2', directory: cwd, title: 'Second task', time_created: startedAt + 4500 });
  insertSession(db, { id: 'ses-3', directory: cwd, title: 'Third task', time_created: startedAt + 6500 });
  insertSession(db, {
    id: 'ses-long',
    directory: cwd,
    title: 'A very long session title about testing',
    time_created: startedAt + 8500,
  });
  insertSession(db, {
    id: 'ses-resumed',
    directory: cwd,
    title: 'Resumed task',
    time_created: startedAt - 120_000,
    time_updated: startedAt + 5000,
  });
  insertSession(db, {
    id: 'ses-old',
    directory: cwd,
    title: 'Earlier task',
    time_created: startedAt - 120_000,
    time_updated: startedAt - 60_000,
  });
  insertSession(db, {
    id: 'ses-late',
    directory: '/work/late',
    title: 'Later task',
    time_created: startedAt + 120_000,
  });
  insertSession(db, {
    id: 'ses-alone',
    directory: '/work/alone',
    title: 'Only one',
    time_created: startedAt + 2500,
  });

  const byTitle = async (title, options = {}) =>
    matchOpencode({ terminal: { startedAt }, pid: null, cwd, title, startedAt, dbPath, ...options });

  assert.equal((await byTitle('OC | Second task')).sessionId, 'ses-2');
  assert.equal((await byTitle('✻ OC | Third task')).sessionId, 'ses-3');
  assert.equal((await byTitle('OC | First task')).sessionId, 'ses-1');
  assert.equal((await byTitle('OC | Resumed task')).sessionId, 'ses-resumed');
  assert.equal((await byTitle('OC | A very long sess…')).sessionId, 'ses-long');
  assert.equal((await byTitle('OC | A very long sess...')).sessionId, 'ses-long');
  assert.equal(
    (await matchOpencode({ terminal: { startedAt }, pid: null, cwd: '/work/late', title: 'OC | Later task', startedAt, dbPath })).sessionId,
    'ses-late',
  );
  assert.equal((await byTitle('OC | Missing title')), null);
  assert.equal((await byTitle('')), null);

  // Without a usable title only the start-time window applies.
  assert.equal(
    (await matchOpencode({ terminal: { startedAt }, pid: null, cwd: '/work/alone', title: '', startedAt, dbPath })).sessionId,
    'ses-alone',
  );
  assert.equal(await byTitle(''), null);

  // Two sessions with the same title are ambiguous.
  insertSession(db, { id: 'ses-2b', directory: cwd, title: 'Second task', time_created: startedAt + 9500 });
  assert.equal(await byTitle('OC | Second task'), null);
});

test('openOpencode maps messages, reasoning, tools, diffs, errors and pages', async (t) => {
  const root = tempDir(t);
  const dbPath = path.join(root, 'opencode.db');
  const db = createDb(dbPath);
  t.after(() => {
    try {
      db.close();
    } catch {}
  });
  const at = Date.parse('2026-12-16T15:00:00.000Z');
  const sessionId = 'ses-main';
  insertSession(db, { id: sessionId, directory: '/work/demo', time_created: at, time_updated: at + 1000 });
  const longThinking = 'r'.repeat(300);
  const longLegacyText = 'b'.repeat(4200);

  insertMessage(db, { id: 'm1', sessionId, type: 'user', seq: 1, time: at + 10, data: { text: 'first question', files: ['shot.png'], time: { created: at + 10 } } });
  insertMessage(db, { id: 'm2', sessionId, type: 'assistant', seq: 2, time: at + 20, data: { content: [], time: { created: at + 20 } } });
  insertPart(db, { messageId: 'm2', sessionId, ordinal: 0, type: 'reasoning', time: at + 20, data: { type: 'reasoning', text: longThinking, time: { created: at + 20 } } });
  insertPart(db, { messageId: 'm2', sessionId, ordinal: 1, type: 'text', time: at + 21, data: { type: 'text', text: 'assistant reply', time: { created: at + 21 } } });
  insertPart(db, {
    messageId: 'm2',
    sessionId,
    ordinal: 2,
    type: 'tool',
    time: at + 22,
    data: { type: 'tool', id: 'tool-1', name: 'shell', state: { status: 'running', input: { command: 'npm test' } }, time: { created: at + 22 } },
  });
  insertMessage(db, { id: 'm3', sessionId, type: 'assistant', seq: 3, time: at + 30, data: { content: [], time: { created: at + 30 } } });
  insertPart(db, {
    messageId: 'm3',
    sessionId,
    ordinal: 0,
    type: 'tool',
    time: at + 30,
    data: {
      type: 'tool',
      id: 'tool-2',
      name: 'edit',
      state: {
        status: 'completed',
        input: { filePath: '/work/demo/src/store.mjs', oldString: 'a\nb\nc', newString: 'a\nB\nC\nd' },
        content: [{ type: 'text', text: 'edited' }],
        metadata: { files: [{ file: '/work/demo/src/store.mjs', patch: '--- a/src/store.mjs\n+++ b/src/store.mjs\n@@ -1 +1 @@\n-old\n+new', status: 'completed' }], truncated: false },
      },
      time: { created: at + 30 },
    },
  });
  insertMessage(db, {
    id: 'm4',
    sessionId,
    type: 'assistant',
    seq: 4,
    time: at + 40,
    data: { content: [], time: { created: at + 40, completed: at + 41 }, error: { name: 'ProviderError', data: { message: 'upstream down' } } },
  });
  insertMessage(db, {
    id: 'm5',
    sessionId,
    type: 'idle',
    seq: 5,
    time: at + 50,
    data: { outcome: 'failed', error: { type: 'stream', message: 'stream broke' }, time: { created: at + 50 } },
  });
  insertMessage(db, { id: 'm6', sessionId, type: 'synthetic', seq: 6, time: at + 60, data: { description: 'internal reminder', text: 'hidden', metadata: { instruction: true }, time: { created: at + 60 } } });
  insertMessage(db, { id: 'm7', sessionId, type: 'user', seq: 7, time: at + 70, data: { text: '<hc from=\'t9\' reach=\'x\'>hello agent</hc>', files: [], time: { created: at + 70 } } });
  insertMessage(db, {
    id: 'm8',
    sessionId,
    type: 'assistant',
    seq: 8,
    time: at + 80,
    data: {
      time: { created: at + 80 },
      content: [
        { type: 'text', text: longLegacyText, time: { created: at + 80 } },
        {
          type: 'tool',
          id: 'tool-3',
          name: 'bash',
          state: {
            status: 'completed',
            input: { command: 'ls' },
            content: [{ type: 'text', text: 'file.txt' }],
            metadata: { exit: 0 },
          },
          time: { created: at + 81 },
        },
      ],
    },
  });

  const pushed = [];
  const reader = await openOpencode({ sessionId, db: dbPath }, { onItems: (items) => pushed.push(...items) });
  t.after(() => reader.close());
  assert.equal(pushed.length, 0);

  const page = await reader.latest(60);
  assert.equal(page.more, false);
  assert.deepEqual(page.items.map((item) => item.kind), [
    'user',
    'thinking',
    'assistant',
    'tool',
    'tool',
    'notice',
    'notice',
    'agent',
    'assistant',
    'tool',
  ]);

  const user = page.items[0];
  assert.equal(user.text, 'first question');
  assert.equal(user.images, 1);

  const thinking = page.items[1];
  assert.equal(thinking.clipped, true);
  assert.equal(thinking.text.length, 240);
  assert.equal((await reader.item(thinking.id)).text.length, 300);

  assert.equal(page.items[2].text, 'assistant reply');

  const shell = page.items[3];
  assert.equal(shell.tool.name, 'shell');
  assert.equal(shell.tool.title, 'Ran npm test');
  assert.equal(shell.tool.status, 'running');
  assert.equal('detail' in shell.tool, false);
  assert.equal((await reader.item(shell.id)).tool.detail.input, 'npm test');

  const edit = page.items[4];
  assert.equal(edit.tool.title, 'Edited store.mjs');
  assert.equal(edit.tool.status, 'ok');
  assert.equal(edit.tool.added, 3);
  assert.equal(edit.tool.removed, 2);
  const editFull = await reader.item(edit.id);
  assert.equal(editFull.tool.added, 3);
  assert.equal(editFull.tool.removed, 2);
  assert.equal(editFull.tool.detail.output, 'edited');
  assert.match(editFull.tool.detail.diff, /\+new/);
  assert.match(editFull.tool.detail.input, /store\.mjs/);

  assert.equal(page.items[5].text, 'Error: upstream down');
  assert.equal(page.items[6].text, 'Error: stream broke');

  const agent = page.items[7];
  assert.equal(agent.kind, 'agent');
  assert.equal(agent.from, 't9');
  assert.equal(agent.text, 'hello agent');

  const legacyText = page.items[8];
  assert.equal(legacyText.clipped, true);
  assert.equal(legacyText.text.length, 4000);
  assert.equal((await reader.item(legacyText.id)).text.length, 4200);

  const legacyTool = page.items[9];
  assert.equal(legacyTool.tool.title, 'Ran ls');
  assert.equal(legacyTool.tool.status, 'ok');
  const legacyToolFull = await reader.item(legacyTool.id);
  assert.equal(legacyToolFull.tool.detail.output, 'file.txt');

  const older = await reader.older(page.items[5].id, 3);
  assert.deepEqual(older.items.map((item) => item.kind), ['assistant', 'tool', 'tool']);
  assert.equal(older.more, true);

  // Stable ids across a fresh open.
  const again = await openOpencode({ sessionId, db: dbPath });
  t.after(() => again.close());
  const second = await again.latest(60);
  assert.deepEqual(second.items.map((item) => item.id), page.items.map((item) => item.id));
});

test('openOpencode follows database changes without polling', async (t) => {
  const root = tempDir(t);
  const dbPath = path.join(root, 'opencode.db');
  const db = createDb(dbPath);
  t.after(() => {
    try {
      db.close();
    } catch {}
  });
  const at = Date.parse('2026-12-16T15:00:00.000Z');
  const sessionId = 'ses-live';
  insertSession(db, { id: sessionId, directory: '/work/live', time_created: at });
  insertMessage(db, { id: 'u1', sessionId, type: 'user', seq: 1, time: at + 1, data: { text: 'go', files: [], time: { created: at + 1 } } });
  insertMessage(db, { id: 'a1', sessionId, type: 'assistant', seq: 2, time: at + 2, data: { content: [], time: { created: at + 2 } } });
  insertPart(db, {
    messageId: 'a1',
    sessionId,
    ordinal: 0,
    type: 'tool',
    time: at + 2,
    data: { type: 'tool', id: 'shell-1', name: 'shell', state: { status: 'running', input: { command: 'npm test' } }, time: { created: at + 2 } },
  });

  const pushed = [];
  const reader = await openOpencode({ sessionId, db: dbPath }, { onItems: (items) => pushed.push(...items) });
  t.after(() => reader.close());
  const initial = await reader.latest(60);
  assert.equal(initial.items.length, 2);
  const toolId = initial.items[1].id;

  db.prepare('UPDATE session_part SET data = ?, time_updated = ? WHERE message_id = ? AND ordinal = 0')
    .run(JSON.stringify({
      type: 'tool',
      id: 'shell-1',
      name: 'shell',
      state: {
        status: 'completed',
        input: { command: 'npm test' },
        content: [{ type: 'text', text: 'ok 12 tests' }],
        metadata: { exit: 0, status: 'completed', truncated: false },
      },
      time: { created: at + 2, completed: at + 3 },
    }), at + 3, 'a1');

  await waitFor(() => pushed.find((item) => item.id === toolId && item.tool?.status === 'ok'));
  const updated = await reader.item(toolId);
  assert.equal(updated.tool.detail.output, 'ok 12 tests');

  insertMessage(db, { id: 'a2', sessionId, type: 'assistant', seq: 3, time: at + 4, data: { content: [], time: { created: at + 4 } } });
  insertPart(db, {
    messageId: 'a2',
    sessionId,
    ordinal: 0,
    type: 'text',
    time: at + 4,
    data: { type: 'text', text: 'live answer', time: { created: at + 4 } },
  });

  await waitFor(() => pushed.find((item) => item.kind === 'assistant' && item.text === 'live answer'));
  const after = await reader.latest(60);
  assert.equal(after.items.at(-1).text, 'live answer');
});

test('openOpencode shows questions with their answers', async (t) => {
  const dbPath = path.join(tempDir(t), 'opencode.db');
  const db = createDb(dbPath);
  t.after(() => db.close());
  const at = Date.parse('2026-12-16T15:00:00.000Z');
  insertSession(db, { id: 'ses-q', directory: '/work/q', time_created: at });
  insertMessage(db, { id: 'msg-q', sessionId: 'ses-q', type: 'assistant', seq: 1, time: at, data: { time: { created: at } } });
  const questions = [
    { header: 'Colour', question: 'Which colour?', options: [{ label: 'Blue', description: 'Blue' }, { label: 'Green', description: 'Like grass' }] },
    { header: 'Extras', question: 'Which extras?', multiple: true, options: [{ label: 'Search' }, { label: 'Sort' }] },
  ];
  insertPart(db, {
    messageId: 'msg-q', sessionId: 'ses-q', ordinal: 0, type: 'tool', time: at,
    data: { type: 'tool', id: 'q-1', name: 'question', state: { status: 'completed', input: { questions }, metadata: { answers: [['Green'], ['Search', 'Sort']] } }, time: { created: at } },
  });
  const reader = await openOpencode({ sessionId: 'ses-q', db: dbPath, path: dbPath });
  t.after(() => reader.close());
  const [item] = (await reader.latest(10)).items;
  assert.equal(item.kind, 'question');
  assert.deepEqual(item.question.answers, { 0: 'Green', 1: ['Search', 'Sort'] });
  assert.deepEqual(item.question.questions[0].options.map((option) => option.description), ['', 'Like grass']);
});

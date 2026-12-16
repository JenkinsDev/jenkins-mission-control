import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { DatabaseSync } from 'node:sqlite';
import { createChats } from '../src/chat/index.mjs';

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

async function setup(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'mc-chat-index-'));
  const sessionsDir = path.join(root, 'sessions');
  const projectsDir = path.join(root, 'projects');
  const cwd = '/tmp/project';
  const projectDir = path.join(projectsDir, cwd.replace(/[^A-Za-z0-9-]/g, '-'));
  await fs.mkdir(sessionsDir, { recursive: true });
  await fs.mkdir(projectDir, { recursive: true });
  const child = spawn('sleep', ['30']);
  t.after(() => child.kill());
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const pid = child.pid;
  const { stdout } = await execFileAsync('ps', ['-p', String(pid), '-o', 'lstart='], {
    env: { ...process.env, TZ: 'UTC' },
  });
  const procStart = stdout.replace(/\s+/g, ' ').trim();
  const sessionId = 'session-1';
  const sessionFile = path.join(sessionsDir, `${pid}.json`);
  await fs.writeFile(sessionFile, JSON.stringify({ pid, sessionId, cwd, procStart }));
  const transcript = path.join(projectDir, `${sessionId}.jsonl`);
  const records = [
    { type: 'user', uuid: 'u1', timestamp: '2026-12-16T10:00:00.000Z', message: { role: 'user', content: 'one' } },
    { type: 'user', uuid: 'u2', timestamp: '2026-12-16T10:00:01.000Z', message: { role: 'user', content: 'two' } },
    { type: 'assistant', uuid: 'a1', timestamp: '2026-12-16T10:00:02.000Z', message: { role: 'assistant', model: 'claude', content: [
      { type: 'tool_use', id: 't1', name: 'Read', input: { file_path: '/tmp/project/a.mjs' } },
    ] } },
    { type: 'user', uuid: 'r1', timestamp: '2026-12-16T10:00:03.000Z', message: { role: 'user', content: [
      { type: 'tool_result', tool_use_id: 't1', content: 'body' },
    ] } },
  ];
  await fs.writeFile(transcript, records.map((record) => JSON.stringify(record)).join('\n') + '\n');
  return { root, sessionsDir, projectsDir, projectDir, pid, cwd, sessionId, transcript, sessionFile };
}

function userRecord(uuid, content) {
  return {
    type: 'user',
    uuid,
    timestamp: '2026-12-16T10:00:00.000Z',
    message: { role: 'user', content },
  };
}

async function appendRecord(file, record) {
  await fs.appendFile(file, JSON.stringify(record) + '\n');
}

async function addTerminalSession(t, env, sessionId, records) {
  const child = spawn('sleep', ['30']);
  t.after(() => child.kill());
  const pid = child.pid;
  const { stdout } = await execFileAsync('ps', ['-p', String(pid), '-o', 'lstart='], {
    env: { ...process.env, TZ: 'UTC' },
  });
  const procStart = stdout.replace(/\s+/g, ' ').trim();
  await fs.writeFile(
    path.join(env.sessionsDir, `${pid}.json`),
    JSON.stringify({ pid, sessionId, cwd: env.cwd, procStart }),
  );
  const transcript = path.join(env.projectDir, `${sessionId}.jsonl`);
  await fs.writeFile(transcript, records.map((record) => JSON.stringify(record)).join('\n') + '\n');
  return { pid, transcript, sessionId };
}

test('createChats opens, pages, returns full items, emits live items and closes', async (t) => {
  const env = await setup(t);
  const events = [];
  const chats = createChats({
    folders: { claude: { sessionsDir: env.sessionsDir, projectsDir: env.projectsDir } },
    onItems: (chat, items) => events.push({ chat, items }),
  });
  t.after(() => chats.closeAll());

  const opened = await chats.open({
    terminal: 'term-1',
    program: 'claude',
    pid: env.pid,
    cwd: env.cwd,
    limit: 2,
  });
  assert.equal(typeof opened.chat, 'string');
  assert.deepEqual(opened.source, { program: 'claude', sessionId: env.sessionId });
  assert.equal(opened.items.length, 2);
  assert.equal(opened.more, true);
  assert.deepEqual(opened.items.map((item) => item.text ?? item.tool.title), ['two', 'Read a.mjs']);
  assert.deepEqual(opened.items.map((item) => item.kind), ['user', 'tool']);
  assert.equal(opened.items[1].tool.status, 'ok');
  assert.equal('detail' in opened.items[1].tool, false);

  const older = await chats.older({ chat: opened.chat, before: opened.items[0].id, limit: 2 });
  assert.deepEqual(older.items.map((item) => item.text), ['one']);
  assert.equal(older.more, false);

  const full = await chats.item({ chat: opened.chat, id: opened.items[1].id });
  assert.equal(full.tool.detail.output, 'body');

  await assert.rejects(chats.item({ chat: opened.chat, id: 'missing' }), (error) => error.code === 'not_found');
  await assert.rejects(chats.older({ chat: 'missing-chat', before: 'x' }), (error) => error.code === 'not_found');
  await assert.rejects(chats.item({ chat: 'missing-chat', id: 'x' }), (error) => error.code === 'not_found');

  const reopened = await chats.open({
    terminal: 'term-1',
    program: 'claude',
    pid: env.pid,
    cwd: env.cwd,
    limit: 2,
  });
  assert.equal(reopened.chat, opened.chat);

  await fs.appendFile(
    env.transcript,
    JSON.stringify({ type: 'user', uuid: 'u3', timestamp: '2026-12-16T10:00:04.000Z', message: { role: 'user', content: 'live' } }) + '\n',
  );
  await waitFor(() => events.some((event) => event.chat === opened.chat && event.items.some((item) => item.text === 'live')));

  assert.deepEqual(await chats.close({ chat: opened.chat }), {});
  assert.equal((await chats.item({ chat: opened.chat, id: full.id })).tool.detail.output, 'body');
  assert.deepEqual(await chats.close({ chat: opened.chat }), {});
  await assert.rejects(chats.item({ chat: opened.chat, id: full.id }), (error) => error.code === 'not_found');
  assert.deepEqual(await chats.close({ chat: opened.chat }), {});
});

test('counts opens per chat and closes the reader only at zero', async (t) => {
  const env = await setup(t);
  const events = [];
  const chats = createChats({
    folders: { claude: { sessionsDir: env.sessionsDir, projectsDir: env.projectsDir } },
    onItems: (chat, items) => events.push({ chat, items }),
  });
  t.after(() => chats.closeAll());

  const params = { terminal: 'term-shared', program: 'claude', pid: env.pid, cwd: env.cwd };
  const first = await chats.open(params);
  const second = await chats.open(params);
  assert.equal(first.chat, second.chat);

  await appendRecord(env.transcript, userRecord('u-third', 'live-one'));
  await waitFor(() => events.some((event) => event.items.some((item) => item.text === 'live-one')));

  await chats.close({ chat: first.chat });
  await appendRecord(env.transcript, userRecord('u-fourth', 'live-two'));
  await waitFor(() => events.some((event) => event.items.some((item) => item.text === 'live-two')));

  await chats.close({ chat: second.chat });
  await appendRecord(env.transcript, userRecord('u-fifth', 'live-three'));
  await sleep(250);
  assert.equal(events.some((event) => event.items.some((item) => item.text === 'live-three')), false);
  await assert.rejects(chats.older({ chat: first.chat, before: 'x' }), (error) => error.code === 'not_found');
});

test('concurrent opens for one terminal share one reader', async (t) => {
  const env = await setup(t);
  const events = [];
  const chats = createChats({
    folders: { claude: { sessionsDir: env.sessionsDir, projectsDir: env.projectsDir } },
    onItems: (chat, items) => events.push({ chat, items }),
  });
  t.after(() => chats.closeAll());

  const params = { terminal: 'term-concurrent', program: 'claude', pid: env.pid, cwd: env.cwd };
  const [first, second] = await Promise.all([chats.open(params), chats.open(params)]);
  assert.equal(first.chat, second.chat);
  assert.deepEqual(first.items, second.items);

  await appendRecord(env.transcript, userRecord('u-concurrent', 'concurrent-live'));
  await waitFor(() => events.some((event) => event.items.some((item) => item.text === 'concurrent-live')));
  await sleep(120);
  assert.equal(
    events.filter((event) => event.items.some((item) => item.text === 'concurrent-live')).length,
    1,
  );

  await chats.close({ chat: first.chat });
  await appendRecord(env.transcript, userRecord('u-still', 'still-open'));
  await waitFor(() => events.some((event) => event.items.some((item) => item.text === 'still-open')));
  await chats.close({ chat: second.chat });
  await appendRecord(env.transcript, userRecord('u-stopped', 'closed-now'));
  await sleep(250);
  assert.equal(events.some((event) => event.items.some((item) => item.text === 'closed-now')), false);
});

test('a changed pid closes the old reader and matches again under the same chat', async (t) => {
  const env = await setup(t);
  const events = [];
  const chats = createChats({
    folders: { claude: { sessionsDir: env.sessionsDir, projectsDir: env.projectsDir } },
    onItems: (chat, items) => events.push({ chat, items }),
  });
  t.after(() => chats.closeAll());

  const params = { terminal: 'term-restart', program: 'claude', pid: env.pid, cwd: env.cwd };
  const first = await chats.open(params);
  await chats.open(params);

  const replacement = await addTerminalSession(t, env, 'session-2', [userRecord('n1', 'new start')]);
  const rematched = await chats.open({ ...params, pid: replacement.pid });
  assert.equal(rematched.chat, first.chat);
  assert.deepEqual(rematched.source, { program: 'claude', sessionId: 'session-2' });
  assert.deepEqual(rematched.items.map((item) => item.text), ['new start']);

  await appendRecord(env.transcript, userRecord('old-live', 'old-reader-live'));
  await sleep(250);
  assert.equal(events.some((event) => event.items.some((item) => item.text === 'old-reader-live')), false);

  await chats.close({ chat: rematched.chat });
  await chats.close({ chat: rematched.chat });
  await appendRecord(replacement.transcript, userRecord('n2', 'new-reader-live'));
  await waitFor(() => events.some((event) => event.items.some((item) => item.text === 'new-reader-live')));
  await chats.close({ chat: rematched.chat });
  await appendRecord(replacement.transcript, userRecord('n3', 'new-reader-closed'));
  await sleep(250);
  assert.equal(events.some((event) => event.items.some((item) => item.text === 'new-reader-closed')), false);
});

test('a failed rematch answers not_found and drops the old chat', async (t) => {
  const env = await setup(t);
  const events = [];
  const chats = createChats({
    folders: { claude: { sessionsDir: env.sessionsDir, projectsDir: env.projectsDir } },
    onItems: (chat, items) => events.push({ chat, items }),
  });
  t.after(() => chats.closeAll());

  const opened = await chats.open({
    terminal: 'term-gone',
    program: 'claude',
    pid: env.pid,
    cwd: env.cwd,
  });
  await assert.rejects(
    chats.open({ terminal: 'term-gone', program: 'claude', pid: env.pid + 100000, cwd: env.cwd }),
    (error) => error.code === 'not_found',
  );
  await assert.rejects(
    chats.item({ chat: opened.chat, id: opened.items[0].id }),
    (error) => error.code === 'not_found',
  );
  await appendRecord(env.transcript, userRecord('gone-live', 'after-failed-match'));
  await sleep(250);
  assert.equal(events.some((event) => event.items.some((item) => item.text === 'after-failed-match')), false);
});

test('a changed program closes the old reader and matches again', async (t) => {
  const env = await setup(t);
  const events = [];
  const chats = createChats({
    folders: {
      claude: { sessionsDir: env.sessionsDir, projectsDir: env.projectsDir },
      codex: { sessionsDir: path.join(env.root, 'no-codex-sessions') },
    },
    onItems: (chat, items) => events.push({ chat, items }),
  });
  t.after(() => chats.closeAll());

  const opened = await chats.open({
    terminal: 'term-program',
    program: 'claude',
    pid: env.pid,
    cwd: env.cwd,
  });
  await assert.rejects(
    chats.open({ terminal: 'term-program', program: 'codex', pid: env.pid, cwd: env.cwd }),
    (error) => error.code === 'not_found',
  );
  await assert.rejects(
    chats.item({ chat: opened.chat, id: opened.items[0].id }),
    (error) => error.code === 'not_found',
  );
  await appendRecord(env.transcript, userRecord('program-live', 'after-program-change'));
  await sleep(250);
  assert.equal(events.some((event) => event.items.some((item) => item.text === 'after-program-change')), false);
});

test('createChats resolves the terminal and reports unsupported or missing sessions', async (t) => {
  const env = await setup(t);
  const chats = createChats({
    folders: { claude: { sessionsDir: env.sessionsDir, projectsDir: env.projectsDir } },
    resolveTerminal: (terminal) =>
      terminal === 'known' ? { program: 'claude', pid: env.pid, cwd: env.cwd } : null,
  });
  t.after(() => chats.closeAll());

  const opened = await chats.open({ terminal: 'known' });
  assert.equal(opened.chat, 'chat:known');
  assert.equal(opened.items.length, 3);

  await assert.rejects(chats.open({ terminal: 'unknown' }), (error) => error.code === 'unsupported');
  await assert.rejects(
    chats.open({ terminal: 'missing', program: 'claude', pid: env.pid + 100000, cwd: env.cwd }),
    (error) => error.code === 'not_found',
  );
  await assert.rejects(chats.open({ terminal: 'other', program: 'mystery' }), (error) => error.code === 'unsupported');
});

async function setupOpenCode(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'mc-chat-index-oc-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const dbPath = path.join(root, 'opencode.db');
  const db = new DatabaseSync(dbPath);
  t.after(() => {
    try {
      db.close();
    } catch {}
  });
  db.exec('PRAGMA journal_mode = WAL');
  db.exec(`
    CREATE TABLE session_v2 (
      id TEXT PRIMARY KEY,
      parent_id TEXT,
      fork_session_id TEXT,
      directory TEXT,
      title TEXT,
      time_created INTEGER,
      time_updated INTEGER
    );
    CREATE TABLE session_message (
      id TEXT PRIMARY KEY,
      session_id TEXT,
      type TEXT,
      seq INTEGER,
      time_created INTEGER,
      time_updated INTEGER,
      data TEXT
    );
    CREATE TABLE session_part (
      message_id TEXT,
      session_id TEXT,
      ordinal INTEGER,
      type TEXT,
      call_id TEXT,
      time_created INTEGER,
      time_updated INTEGER,
      data TEXT
    );
  `);
  const startedAt = Date.parse('2026-12-16T15:00:00.000Z');
  const cwd = '/tmp/opencode-project';
  const addSession = (id, title, created) => {
    db.prepare('INSERT INTO session_v2 VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(id, null, null, cwd, title, created, created);
    addMessage(id, 1, title.toLowerCase().replace(/\s+/g, ' '), created + 10);
  };
  const addMessage = (sessionId, seq, text, at) => {
    const id = `${sessionId}-m${seq}`;
    db.prepare('INSERT INTO session_message VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(id, sessionId, 'user', seq, at, at, JSON.stringify({ text, files: [], time: { created: at } }));
  };
  addSession('ses-first', 'First task', startedAt + 2500);
  addSession('ses-second', 'Second task', startedAt + 4500);
  addSession('ses-third', 'Third task', startedAt + 6500);
  return { db, dbPath, startedAt, cwd, addMessage };
}

test('createChats passes title and startedAt and rematches sessions on every open', async (t) => {
  const env = await setupOpenCode(t);
  let terminalTitle = 'OC | First task';
  const events = [];
  const chats = createChats({
    folders: { opencode: { dbPath: env.dbPath } },
    resolveTerminal: (terminal) =>
      terminal === 'term-title'
        ? {
            program: 'opencode',
            pid: 999999,
            cwd: env.cwd,
            title: terminalTitle,
            startedAt: env.startedAt,
          }
        : null,
    onItems: (chat, items) => events.push({ chat, items }),
  });
  t.after(() => chats.closeAll());

  const opened = await chats.open({ terminal: 'term-title' });
  assert.equal(opened.chat, 'chat:term-title');
  assert.deepEqual(opened.source, { program: 'opencode', sessionId: 'ses-first' });
  assert.deepEqual(opened.items.map((item) => item.text), ['first task']);

  const viaParams = await chats.open({
    terminal: 'term-params',
    program: 'opencode',
    pid: 999999,
    cwd: env.cwd,
    title: 'OC | Second task',
    startedAt: env.startedAt,
  });
  assert.deepEqual(viaParams.source, { program: 'opencode', sessionId: 'ses-second' });
  assert.deepEqual(viaParams.items.map((item) => item.text), ['second task']);

  // Switching session inside the same process replaces the reader.
  terminalTitle = 'OC | Second task';
  const switched = await chats.open({ terminal: 'term-title' });
  assert.equal(switched.chat, opened.chat);
  assert.deepEqual(switched.source, { program: 'opencode', sessionId: 'ses-second' });
  assert.deepEqual(switched.items.map((item) => item.text), ['second task']);

  env.addMessage('ses-first', 2, 'first live', env.startedAt + 10_000);
  await sleep(250);
  assert.equal(events.some((event) => event.items.some((item) => item.text === 'first live')), false);

  env.addMessage('ses-second', 2, 'second live', env.startedAt + 10_100);
  await waitFor(() => events.some((event) => event.chat === opened.chat && event.items.some((item) => item.text === 'second live')));

  // A failed match with the same pid and program keeps the current reader.
  terminalTitle = 'OC | No such session';
  const kept = await chats.open({ terminal: 'term-title' });
  assert.equal(kept.chat, opened.chat);
  assert.deepEqual(kept.source, { program: 'opencode', sessionId: 'ses-second' });
  assert.equal(kept.items.some((item) => item.text === 'second live'), true);

  env.addMessage('ses-second', 3, 'still live', env.startedAt + 10_200);
  await waitFor(() => events.some((event) => event.chat === opened.chat && event.items.some((item) => item.text === 'still live')));
});

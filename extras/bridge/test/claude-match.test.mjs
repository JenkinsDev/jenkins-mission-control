import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { matchClaude } from '../src/chat/claude.mjs';

const execFileAsync = promisify(execFile);

async function procStart(pid) {
  const { stdout } = await execFileAsync('ps', ['-p', String(pid), '-o', 'lstart='], {
    env: { ...process.env, TZ: 'UTC' },
  });
  return stdout.replace(/\s+/g, ' ').trim();
}

async function setup(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'mc-claude-match-'));
  const sessionsDir = path.join(root, 'sessions');
  const projectsDir = path.join(root, 'projects');
  const cwd = '/tmp/project';
  await fs.mkdir(sessionsDir, { recursive: true });
  await fs.mkdir(projectsDir, { recursive: true });
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  return { root, sessionsDir, projectsDir, cwd };
}

async function addTranscript(env, sessionId, cwd = env.cwd) {
  const projectDir = path.join(env.projectsDir, cwd.replace(/[^A-Za-z0-9-]/g, '-'));
  await fs.mkdir(projectDir, { recursive: true });
  const transcript = path.join(projectDir, `${sessionId}.jsonl`);
  const record = {
    type: 'user',
    uuid: 'u1',
    timestamp: '2026-12-16T10:00:00.000Z',
    message: { role: 'user', content: 'hello' },
  };
  await fs.writeFile(transcript, JSON.stringify(record) + '\n');
  return transcript;
}

async function addSession(env, options) {
  const {
    pid,
    sessionId,
    cwd = env.cwd,
    pidDomain = 'sandbox',
    kind = 'interactive',
    startedAt,
    updatedAt,
    writeTranscript = true,
    extra = {},
  } = options;
  const file = path.join(env.sessionsDir, `${pid}.json`);
  await fs.writeFile(
    file,
    JSON.stringify({ pid, sessionId, cwd, pidDomain, kind, startedAt, updatedAt, ...extra }),
  );
  const transcript = writeTranscript ? await addTranscript(env, sessionId, cwd) : null;
  return { file, transcript, pid, sessionId };
}

test('exact pid file wins over a scan candidate', async (t) => {
  const env = await setup(t);
  const startedAt = 1_700_000_000_000;
  const exactId = 'exact-session';
  const exactFile = path.join(env.sessionsDir, `${process.pid}.json`);
  await fs.writeFile(
    exactFile,
    JSON.stringify({
      pid: process.pid,
      sessionId: exactId,
      cwd: env.cwd,
      procStart: await procStart(process.pid),
      pidDomain: 'sandbox',
      kind: 'interactive',
    }),
  );
  const exactTranscript = await addTranscript(env, exactId);
  await addSession(env, {
    pid: 41001,
    sessionId: 'scan-session',
    startedAt: startedAt + 1000,
    updatedAt: startedAt + 1000,
  });

  const source = await matchClaude({
    pid: process.pid,
    cwd: env.cwd,
    startedAt,
    sessionsDir: env.sessionsDir,
    projectsDir: env.projectsDir,
  });
  assert.ok(source);
  assert.equal(source.sessionId, exactId);
  assert.equal(source.path, exactTranscript);
  assert.equal(source.sessionsFile, exactFile);
  assert.equal(source.pid, process.pid);
  assert.equal('matchedBy' in source, false);
});

test('matches by scan when there is no pid file and the candidate has a sandbox pid domain', async (t) => {
  const env = await setup(t);
  const startedAt = 1_700_000_000_000;
  const candidate = await addSession(env, {
    pid: 41002,
    sessionId: 'sandbox-session',
    pidDomain: 'sandbox',
    startedAt: startedAt + 2000,
    updatedAt: startedAt + 2500,
  });

  const source = await matchClaude({
    pid: 42000,
    cwd: env.cwd,
    startedAt,
    sessionsDir: env.sessionsDir,
    projectsDir: env.projectsDir,
  });
  assert.ok(source);
  assert.equal(source.program, 'claude');
  assert.equal(source.sessionId, 'sandbox-session');
  assert.equal(source.cwd, env.cwd);
  assert.equal(source.path, candidate.transcript);
  assert.equal(source.pid, 41002);
  assert.equal(source.sessionsFile, candidate.file);
  assert.equal(source.sessionsDir, env.sessionsDir);
  assert.equal(source.projectsDir, env.projectsDir);
  assert.equal(source.matchedBy, 'scan');
});

test('ignores candidates in another folder', async (t) => {
  const env = await setup(t);
  const startedAt = 1_700_000_000_000;
  await addSession(env, {
    pid: 41003,
    sessionId: 'other-folder',
    cwd: '/tmp/other-project',
    startedAt: startedAt + 1000,
    updatedAt: startedAt + 1000,
  });

  const source = await matchClaude({
    pid: 42001,
    cwd: env.cwd,
    startedAt,
    sessionsDir: env.sessionsDir,
    projectsDir: env.projectsDir,
  });
  assert.equal(source, null);
});

test('picks the candidate started just after the terminal when the terminal started between two sessions', async (t) => {
  const env = await setup(t);
  const startedAt = 1_700_000_000_000;
  await addSession(env, {
    pid: 41004,
    sessionId: 'before-terminal',
    startedAt: startedAt - 4000,
    updatedAt: startedAt - 1000,
  });
  const later = await addSession(env, {
    pid: 41005,
    sessionId: 'after-terminal',
    startedAt: startedAt + 1000,
    updatedAt: startedAt + 1500,
  });

  const source = await matchClaude({
    pid: 42002,
    cwd: env.cwd,
    startedAt,
    sessionsDir: env.sessionsDir,
    projectsDir: env.projectsDir,
  });
  assert.ok(source);
  assert.equal(source.sessionId, later.sessionId);
  assert.equal(source.pid, later.pid);
  assert.equal(source.matchedBy, 'scan');
});

test('does not pick a candidate started more than 5 s before the terminal when a later one exists', async (t) => {
  const env = await setup(t);
  const startedAt = 1_700_000_000_000;
  await addSession(env, {
    pid: 41006,
    sessionId: 'old-session',
    startedAt: startedAt - 20_000,
    updatedAt: startedAt - 1000,
  });
  const later = await addSession(env, {
    pid: 41007,
    sessionId: 'new-session',
    startedAt: startedAt + 500,
    updatedAt: startedAt + 500,
  });

  const source = await matchClaude({
    pid: 42003,
    cwd: env.cwd,
    startedAt,
    sessionsDir: env.sessionsDir,
    projectsDir: env.projectsDir,
  });
  assert.ok(source);
  assert.equal(source.sessionId, later.sessionId);
});

test('returns null when two candidates started within 2 s of each other', async (t) => {
  const env = await setup(t);
  const startedAt = 1_700_000_000_000;
  await addSession(env, {
    pid: 41008,
    sessionId: 'close-a',
    startedAt: startedAt + 1000,
    updatedAt: startedAt + 1000,
  });
  await addSession(env, {
    pid: 41009,
    sessionId: 'close-b',
    startedAt: startedAt + 2500,
    updatedAt: startedAt + 2500,
  });

  const source = await matchClaude({
    pid: 42004,
    cwd: env.cwd,
    startedAt,
    sessionsDir: env.sessionsDir,
    projectsDir: env.projectsDir,
  });
  assert.equal(source, null);
});

test('skips a candidate with the host pid domain whose pid is alive on this host', async (t) => {
  const env = await setup(t);
  const startedAt = 1_700_000_000_000;
  await addSession(env, {
    pid: process.pid,
    sessionId: 'live-other',
    pidDomain: process.platform,
    startedAt: startedAt + 1000,
    updatedAt: startedAt + 1000,
  });

  const source = await matchClaude({
    pid: 42005,
    cwd: env.cwd,
    startedAt,
    sessionsDir: env.sessionsDir,
    projectsDir: env.projectsDir,
  });
  assert.equal(source, null);
});

test('picks the newest updatedAt when startedAt is missing', async (t) => {
  const env = await setup(t);
  await addSession(env, {
    pid: 41010,
    sessionId: 'older-update',
    updatedAt: 1_700_000_000_000,
  });
  const newer = await addSession(env, {
    pid: 41011,
    sessionId: 'newer-update',
    updatedAt: 1_700_000_010_000,
  });

  const source = await matchClaude({
    pid: 42006,
    cwd: env.cwd,
    sessionsDir: env.sessionsDir,
    projectsDir: env.projectsDir,
  });
  assert.ok(source);
  assert.equal(source.sessionId, newer.sessionId);
  assert.equal(source.matchedBy, 'scan');
});

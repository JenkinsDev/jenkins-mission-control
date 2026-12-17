import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { matchClaude } from '../src/chat/claude.mjs';

async function setup(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'mc-claude-match-'));
  const sessionsDir = path.join(root, 'sessions');
  const projectsDir = path.join(root, 'projects');
  const procDir = path.join(root, 'proc');
  const cwd = '/tmp/project';
  await fs.mkdir(sessionsDir, { recursive: true });
  await fs.mkdir(projectsDir, { recursive: true });
  await fs.mkdir(procDir, { recursive: true });
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  return { root, sessionsDir, projectsDir, procDir, cwd };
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
    procStart,
    pidDomain = 'linux:abc:pid:[4026531836]',
    kind = 'interactive',
  } = options;
  const file = path.join(env.sessionsDir, `${pid}.json`);
  await fs.writeFile(
    file,
    JSON.stringify({ pid, sessionId, cwd, procStart, pidDomain, kind }),
  );
  const transcript = await addTranscript(env, sessionId, cwd);
  return { file, transcript, pid, sessionId };
}

function statText(command, ticks) {
  const afterName = ['S', ...Array.from({ length: 18 }, (_, index) => String(index + 1)), ticks];
  assert.equal(afterName.length, 20);
  assert.equal(afterName[19], ticks);
  return `${1000} ${command} ${afterName.join(' ')}\n`;
}

async function addProcStat(env, pid, command, ticks) {
  const dir = path.join(env.procDir, String(pid));
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, 'stat'), statText(command, ticks));
}

test('matches Linux procStart ticks against field 22 of /proc/<pid>/stat', async (t) => {
  const env = await setup(t);
  const pid = 41001;
  const candidate = await addSession(env, {
    pid,
    sessionId: 'linux-session',
    procStart: '51479377',
  });
  await addProcStat(env, pid, '(my (weird) name)', '51479377');

  const source = await matchClaude({
    pid,
    cwd: env.cwd,
    sessionsDir: env.sessionsDir,
    projectsDir: env.projectsDir,
    procDir: env.procDir,
  });
  assert.ok(source);
  assert.equal(source.program, 'claude');
  assert.equal(source.sessionId, candidate.sessionId);
  assert.equal(source.cwd, env.cwd);
  assert.equal(source.path, candidate.transcript);
  assert.equal(source.pid, pid);
  assert.equal(source.sessionsFile, candidate.file);
  assert.equal(source.sessionsDir, env.sessionsDir);
  assert.equal(source.projectsDir, env.projectsDir);
});

test('returns null when Linux procStart ticks do not match /proc/<pid>/stat', async (t) => {
  const env = await setup(t);
  const pid = 41002;
  await addSession(env, { pid, sessionId: 'wrong-ticks', procStart: '51479377' });
  await addProcStat(env, pid, '(my (weird) name)', '51479378');

  const source = await matchClaude({
    pid,
    cwd: env.cwd,
    sessionsDir: env.sessionsDir,
    projectsDir: env.projectsDir,
    procDir: env.procDir,
  });
  assert.equal(source, null);
});

test('returns null when the /proc stat file is missing', async (t) => {
  const env = await setup(t);
  const pid = 41003;
  await addSession(env, { pid, sessionId: 'missing-proc', procStart: '51479377' });

  const source = await matchClaude({
    pid,
    cwd: env.cwd,
    sessionsDir: env.sessionsDir,
    projectsDir: env.projectsDir,
    procDir: env.procDir,
  });
  assert.equal(source, null);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openStore } from '../src/store.mjs';
import { createHttpServer } from '../src/http.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serverEntry = path.join(__dirname, '..', 'server.mjs');

async function startHttp(t) {
  const store = openStore(':memory:');
  const { server, shutdown } = createHttpServer(store, { version: '0.1.0' });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const port = server.address().port;
  let closed = false;
  const close = async () => {
    if (closed) return;
    closed = true;
    shutdown();
    await new Promise((resolve) => server.close(() => resolve()));
    try {
      store.close();
    } catch {
      // Already closed by the test.
    }
  };
  t.after(close);
  return { store, server, port, base: `http://127.0.0.1:${port}`, shutdown, close };
}

async function api(base, method, pathname, options = {}) {
  const headers = { ...(options.headers || {}) };
  let body;
  if (options.json !== undefined) {
    if (!Object.keys(headers).some((key) => key.toLowerCase() === 'content-type')) {
      headers['content-type'] = 'application/json';
    }
    body = JSON.stringify(options.json);
  } else if (options.body !== undefined) {
    body = options.body;
  }
  const res = await fetch(base + pathname, { method, headers, body });
  const raw = await res.text();
  let data = null;
  if (raw.length > 0) {
    try {
      data = JSON.parse(raw);
    } catch {
      data = raw;
    }
  }
  return { status: res.status, headers: res.headers, data, raw };
}

function rawRequest(port, { method = 'GET', path: pathname = '/health', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: '127.0.0.1', port, method, path: pathname, headers },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          const raw = Buffer.concat(chunks).toString('utf8');
          let data = null;
          if (raw.length > 0) {
            try {
              data = JSON.parse(raw);
            } catch {
              data = raw;
            }
          }
          resolve({ status: res.statusCode, headers: res.headers, raw, data });
        });
      },
    );
    req.on('error', reject);
    if (body !== undefined) req.write(body);
    req.end();
  });
}

test('REST routes, shapes, error bodies and method rules', async (t) => {
  const { base } = await startHttp(t);

  let res = await api(base, 'GET', '/health');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /^application\/json; charset=utf-8/);
  assert.deepEqual(res.data, { name: 'mc-kanban', version: '0.1.0', rev: 0 });

  res = await api(base, 'POST', '/projects', {
    json: { name: 'Mission Control', folder: '/tmp/mc' },
  });
  assert.equal(res.status, 201);
  assert.equal(res.data.project.id, 'MC');
  assert.equal(res.data.project.folder, '/tmp/mc');
  assert.equal(res.data.rev, 1);
  assert.deepEqual(
    res.data.columns.map((column) => column.name),
    ['To do', 'In progress', 'Done'],
  );
  const todo = res.data.columns[0].id;
  const doing = res.data.columns[1].id;

  res = await api(base, 'GET', '/projects');
  assert.equal(res.status, 200);
  assert.deepEqual(res.data.projects.map((project) => project.id), ['MC']);
  assert.equal(res.data.projects[0].cards, 0);
  assert.equal(res.data.rev, 1);

  res = await api(base, 'GET', '/projects/mc');
  assert.equal(res.status, 200);
  assert.equal(res.data.project.name, 'Mission Control');

  res = await api(base, 'PATCH', '/projects/MC', {
    json: { name: 'Renamed', folder: null },
  });
  assert.equal(res.status, 200);
  assert.equal(res.data.name, 'Renamed');
  assert.equal(res.data.folder, null);
  res = await api(base, 'PATCH', '/projects/MC', { json: {} });
  assert.equal(res.status, 400);
  assert.equal(res.data.error.code, 'invalid');

  res = await api(base, 'POST', '/projects/MC/columns', { json: { name: 'Later' } });
  assert.equal(res.status, 201);
  const later = res.data.id;
  assert.equal(res.data.position, 3);
  res = await api(base, 'PATCH', `/columns/${later}`, {
    json: { name: 'Last', position: 0 },
  });
  assert.equal(res.status, 200);
  assert.deepEqual(res.data, { id: later, name: 'Last', position: 0, done: false });
  res = await api(base, 'GET', '/projects/MC');
  assert.equal(res.data.columns[0].id, later);

  res = await api(base, 'POST', `/columns/${todo}/cards`, {
    json: { title: 'First card', description: 'Details', position: 0 },
  });
  assert.equal(res.status, 201);
  const card = res.data;
  assert.equal(card.id, 'MC-1');
  assert.equal(card.project_id, 'MC');
  assert.equal(card.notes.length, 0);
  assert.equal(card.has_description, true);
  assert.equal(card.position, 0);

  res = await api(base, 'GET', '/cards/mc-1');
  assert.equal(res.status, 200);
  assert.equal(res.data.id, 'MC-1');

  res = await api(base, 'PATCH', '/cards/MC-1', {
    json: { title: 'Edited', rev: card.rev },
  });
  assert.equal(res.status, 200);
  assert.equal(res.data.rev, card.rev + 1);
  assert.equal(res.data.title, 'Edited');
  res = await api(base, 'PATCH', '/cards/MC-1', {
    json: { title: 'Stale', rev: card.rev },
  });
  assert.equal(res.status, 409);
  assert.equal(res.data.error.code, 'conflict');
  assert.match(res.data.error.message, /changed since you read it/);

  res = await api(base, 'PATCH', '/cards/MC-1', { json: { agent: 'term-1' } });
  assert.equal(res.status, 200);
  assert.equal(res.data.agent, 'term-1');
  const revBeforeNoop = (await api(base, 'GET', '/health')).data.rev;
  res = await api(base, 'PATCH', '/cards/MC-1', { json: { agent: 'term-1' } });
  assert.equal(res.status, 200);
  assert.equal((await api(base, 'GET', '/health')).data.rev, revBeforeNoop);
  res = await api(base, 'PATCH', '/cards/MC-1', { json: { agent: 'term-1', extra: 1 } });
  assert.equal(res.status, 400);
  assert.equal(res.data.error.code, 'invalid');

  res = await api(base, 'POST', '/cards/MC-1/move', {
    json: { column_id: doing, position: 5 },
  });
  assert.equal(res.status, 200);
  assert.equal(res.data.column_id, doing);
  assert.equal(res.data.position, 0);

  res = await api(base, 'POST', '/cards/MC-1/notes', {
    json: { author: 'you', body: 'Started  ' },
  });
  assert.equal(res.status, 201);
  assert.equal(res.data.body, 'Started');
  const note = res.data;
  res = await api(base, 'GET', '/cards/MC-1');
  assert.equal(res.data.notes.length, 1);
  assert.equal(res.data.notes[0].id, note.id);

  res = await api(base, 'POST', '/projects', { json: { name: 'Mission Control' } });
  assert.equal(res.status, 201);
  assert.equal(res.data.project.id, 'MC2');

  res = await api(base, 'PATCH', '/cards/MC-1', { json: { archived: true } });
  assert.equal(res.status, 200);
  assert.equal(res.data.archived, true);
  res = await api(base, 'GET', '/projects/MC');
  assert.equal(
    res.data.columns.find((column) => column.id === doing).cards.length,
    0,
  );
  res = await api(base, 'GET', '/projects/MC?archived=1');
  assert.equal(res.data.archived.length, 1);
  assert.equal(res.data.archived[0].id, 'MC-1');

  res = await api(base, 'PATCH', '/projects/MC', { json: { archived: true } });
  assert.equal(res.status, 200);
  assert.equal(res.data.archived, true);
  res = await api(base, 'GET', '/projects');
  assert.deepEqual(res.data.projects.map((project) => project.id), ['MC2']);
  res = await api(base, 'GET', '/projects?archived=1');
  assert.deepEqual(res.data.projects.map((project) => project.id).sort(), ['MC', 'MC2']);
  res = await api(base, 'POST', '/projects/MC/columns', { json: { name: 'Nope' } });
  assert.equal(res.status, 409);
  assert.equal(res.data.error.code, 'conflict');
  res = await api(base, 'PATCH', '/projects/MC', { json: { archived: false } });
  assert.equal(res.status, 200);
  assert.equal(res.data.archived, false);

  res = await api(base, 'PATCH', `/notes/${note.id}`, { json: { body: 'Started **now**' } });
  assert.equal(res.status, 200);
  assert.deepEqual(res.data, { ...note, body: 'Started **now**' });
  res = await api(base, 'GET', '/cards/MC-1');
  assert.equal(res.data.notes[0].body, 'Started **now**');
  res = await api(base, 'PATCH', `/notes/${note.id}`, { json: { body: '  ' } });
  assert.equal(res.status, 400);
  res = await api(base, 'PATCH', '/notes/9999', { json: { body: 'x' } });
  assert.equal(res.status, 404);

  res = await api(base, 'DELETE', `/notes/${note.id}`);
  assert.equal(res.status, 204);
  assert.equal(res.raw, '');
  res = await api(base, 'DELETE', '/notes/9999');
  assert.equal(res.status, 404);
  assert.equal(res.data.error.code, 'not_found');

  res = await api(base, 'DELETE', '/cards/MC-1');
  assert.equal(res.status, 204);
  res = await api(base, 'GET', '/cards/MC-1');
  assert.equal(res.status, 404);
  assert.equal(res.data.error.code, 'not_found');

  res = await api(base, 'POST', `/columns/${doing}/cards`, { json: { title: 'In doing' } });
  assert.equal(res.status, 201);
  const inDoing = res.data.id;
  res = await api(base, 'DELETE', `/columns/${doing}`);
  assert.equal(res.status, 409);
  assert.equal(res.data.error.code, 'conflict');
  res = await api(base, 'DELETE', `/columns/${doing}?move_to=${todo}`);
  assert.equal(res.status, 204);
  res = await api(base, 'GET', `/cards/${inDoing}`);
  assert.equal(res.data.column_id, todo);

  res = await api(base, 'DELETE', '/projects/MC2');
  assert.equal(res.status, 204);
  res = await api(base, 'GET', '/projects/MC2');
  assert.equal(res.status, 404);
  assert.equal(res.data.error.code, 'not_found');

  res = await api(base, 'GET', '/nope');
  assert.equal(res.status, 404);
  assert.equal(res.data.error.code, 'not_found');
  res = await api(base, 'POST', '/health', { json: {} });
  assert.equal(res.status, 405);
  assert.equal(res.headers.get('allow'), 'GET');
});

test('request guards: Host, Origin, content type, body size and JSON', async (t) => {
  const { base, port } = await startHttp(t);

  let res = await rawRequest(port, { path: '/health', headers: { Host: 'evil.example:1' } });
  assert.equal(res.status, 403);
  assert.equal(res.data.error.code, 'forbidden');
  res = await rawRequest(port, { path: '/health', headers: { Host: `127.0.0.1:${port}` } });
  assert.equal(res.status, 200);
  res = await rawRequest(port, { path: '/health', headers: { Host: `localhost:${port}` } });
  assert.equal(res.status, 200);
  res = await rawRequest(port, {
    path: '/health',
    headers: { Host: `127.0.0.1:${port + 1}` },
  });
  assert.equal(res.status, 403);

  res = await rawRequest(port, {
    path: '/health',
    headers: { Origin: `http://127.0.0.1:${port}` },
  });
  assert.equal(res.status, 403);
  assert.equal(res.data.error.code, 'forbidden');

  res = await rawRequest(port, {
    method: 'POST',
    path: '/projects',
    headers: { 'content-type': 'text/plain' },
    body: JSON.stringify({ name: 'X' }),
  });
  assert.equal(res.status, 400);
  assert.equal(res.data.error.code, 'invalid');
  res = await rawRequest(port, {
    method: 'POST',
    path: '/projects',
    body: JSON.stringify({ name: 'X' }),
  });
  assert.equal(res.status, 400);
  assert.equal(res.data.error.code, 'invalid');

  for (const rawBody of ['{bad', '[]', 'null', '"text"', '42']) {
    res = await rawRequest(port, {
      method: 'POST',
      path: '/projects',
      headers: { 'content-type': 'application/json' },
      body: rawBody,
    });
    assert.equal(res.status, 400, rawBody);
    assert.equal(res.data.error.code, 'invalid');
  }

  const baseJson = JSON.stringify({ name: 'Padding' });
  const atLimit = baseJson + ' '.repeat(256 * 1024 - Buffer.byteLength(baseJson));
  assert.equal(Buffer.byteLength(atLimit), 256 * 1024);
  res = await rawRequest(port, {
    method: 'POST',
    path: '/projects',
    headers: { 'content-type': 'application/json' },
    body: atLimit,
  });
  assert.equal(res.status, 201);
  res = await rawRequest(port, {
    method: 'POST',
    path: '/projects',
    headers: { 'content-type': 'application/json' },
    body: atLimit + ' ',
  });
  assert.equal(res.status, 413);
  assert.equal(res.data.error.code, 'too_large');

  res = await api(base, 'POST', '/projects', { json: { name: 'X', nope: 1 } });
  assert.equal(res.status, 400);
  assert.equal(res.data.error.code, 'invalid');
  res = await api(base, 'POST', '/projects', { json: { name: 5 } });
  assert.equal(res.status, 400);
  assert.equal(res.data.error.code, 'invalid');
});

test('/changes answers stale or missing since at once and wakes on mutations', async (t) => {
  const { base, shutdown } = await startHttp(t);

  let res = await api(base, 'GET', '/changes');
  assert.equal(res.status, 200);
  assert.deepEqual(res.data, { rev: 0 });
  res = await api(base, 'GET', '/changes?since=abc');
  assert.equal(res.status, 200);
  assert.deepEqual(res.data, { rev: 0 });

  res = await api(base, 'POST', '/projects', { json: { name: 'Changer' } });
  assert.equal(res.status, 201);
  const rev = (await api(base, 'GET', '/health')).data.rev;
  assert.equal(rev, 1);

  res = await api(base, 'GET', `/changes?since=0`);
  assert.equal(res.status, 200);
  assert.deepEqual(res.data, { rev });
  res = await api(base, 'GET', '/changes?since=nope');
  assert.deepEqual(res.data, { rev });

  const controller = new AbortController();
  t.after(() => controller.abort());
  const pending = fetch(`${base}/changes?since=${rev}`, {
    signal: controller.signal,
  }).then(async (response) => ({ status: response.status, data: await response.json() }));
  const early = await Promise.race([
    pending.then(() => 'resolved'),
    new Promise((resolve) => setTimeout(() => resolve('waiting'), 80)),
  ]);
  assert.equal(early, 'waiting');
  await api(base, 'POST', '/projects', { json: { name: 'Waker' } });
  const woke = await pending;
  assert.equal(woke.status, 200);
  assert.equal(woke.data.rev, rev + 1);

  // Shutdown answers an open /changes request with the current rev first.
  const second = await startHttp(t);
  const secondRev = second.store.getRev();
  const controller2 = new AbortController();
  t.after(() => controller2.abort());
  const openPoll = fetch(`${second.base}/changes?since=${secondRev}`, {
    signal: controller2.signal,
  }).then(async (response) => ({ status: response.status, data: await response.json() }));
  await new Promise((resolve) => setTimeout(resolve, 80));
  second.shutdown();
  const answered = await openPoll;
  assert.equal(answered.status, 200);
  assert.equal(answered.data.rev, secondRev);
});

test('server exits 0 when the port holds mc-kanban, otherwise 1', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mc-kanban-port-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  async function runWithDummy(healthBody, dataDir) {
    const dummy = http.createServer((req, res) => {
      if (req.url === '/health') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify(healthBody));
        return;
      }
      res.writeHead(404);
      res.end();
    });
    await new Promise((resolve, reject) => {
      dummy.once('error', reject);
      dummy.listen(0, '127.0.0.1', resolve);
    });
    const port = dummy.address().port;
    try {
      return await new Promise((resolve, reject) => {
        const child = spawn(process.execPath, [serverEntry], {
          cwd: path.join(__dirname, '..'),
          env: {
            ...process.env,
            MC_KANBAN_PORT: String(port),
            MC_KANBAN_DATA: dataDir,
          },
          stdio: ['ignore', 'pipe', 'pipe'],
        });
        let stderr = '';
        child.stderr.on('data', (chunk) => {
          stderr += chunk;
        });
        const timer = setTimeout(() => {
          child.kill('SIGKILL');
          reject(new Error('server did not exit'));
        }, 5000);
        child.on('error', reject);
        child.on('exit', (code) => {
          clearTimeout(timer);
          resolve({ code, stderr });
        });
      });
    } finally {
      await new Promise((resolve) => dummy.close(() => resolve()));
    }
  }

  const healthy = await runWithDummy(
    { name: 'mc-kanban', version: '0.1.0', rev: 0 },
    path.join(dir, 'healthy'),
  );
  assert.equal(healthy.code, 0);
  assert.equal(healthy.stderr.trim().split('\n').length, 1);
  assert.match(healthy.stderr, /already in use/i);

  const other = await runWithDummy({ name: 'something-else' }, path.join(dir, 'other'));
  assert.equal(other.code, 1);
  assert.equal(other.stderr.trim().split('\n').length, 1);
  assert.match(other.stderr, /already in use/i);
});

test('priority, done and link routes', async (t) => {
  const { base, store } = await startHttp(t);
  const board = store.createProject({ name: 'Links', key: 'LK' });
  store.createCard(board.columns[0].id, { title: 'First' });
  store.createCard(board.columns[0].id, { title: 'Second' });

  let res = await api(base, 'PATCH', '/cards/LK-1', { json: { priority: 'low' } });
  assert.equal(res.status, 200);
  assert.equal(res.data.priority, 'low');
  res = await api(base, 'PATCH', `/columns/${board.columns[1].id}`, { json: { done: true } });
  assert.equal(res.data.done, true);

  res = await api(base, 'POST', '/links', { json: { kind: 'needs', from: 'lk-2', to: 'LK-1' } });
  assert.equal(res.status, 201);
  assert.deepEqual(res.data, { id: res.data.id, kind: 'needs', from: 'LK-2', to: 'LK-1' });
  const { id } = res.data;
  res = await api(base, 'GET', '/projects/LK');
  assert.deepEqual(res.data.links, [{ id, kind: 'needs', from: 'LK-2', to: 'LK-1' }]);
  res = await api(base, 'POST', '/links', { json: { kind: 'needs', from: 'LK-1', to: 'LK-2' } });
  assert.equal(res.status, 409);
  res = await api(base, 'GET', '/links');
  assert.equal(res.status, 405);
  res = await api(base, 'DELETE', `/links/${id}`);
  assert.equal(res.status, 204);
  res = await api(base, 'DELETE', `/links/${id}`);
  assert.equal(res.status, 404);
});

test('callout routes: list filters, post, patch, read and method rules', async (t) => {
  const { base, store } = await startHttp(t);
  const board = store.createProject({ name: 'Calls', key: 'CL' });
  const card = store.createCard(board.columns[0].id, { title: 'Card' });

  let res = await api(base, 'GET', '/callouts');
  assert.equal(res.status, 200);
  assert.deepEqual(res.data, { callouts: [], rev: store.getRev() });

  res = await api(base, 'POST', '/callouts', {
    json: { kind: 'note', agent: '  t9  ', title: '  Heads up  ', body: 'Body  ', card: 'cl-1' },
  });
  assert.equal(res.status, 201);
  const note = res.data;
  assert.equal(note.kind, 'note');
  assert.equal(note.agent, 't9');
  assert.equal(note.title, 'Heads up');
  assert.equal(note.body, 'Body');
  assert.equal(note.card, card.id);
  assert.equal(note.read_at, null);
  assert.equal(note.closed_at, null);
  assert.equal(note.answer, null);

  res = await api(base, 'POST', '/callouts', {
    json: { kind: 'decision', agent: 't4', title: 'Decide', card: card.id },
  });
  assert.equal(res.status, 201);
  const decision = res.data;
  assert.equal(decision.body, '');
  assert.equal(decision.card, card.id);

  res = await api(base, 'GET', '/cards/CL-1');
  assert.deepEqual(res.data.callouts.map((item) => item.id), [note.id, decision.id]);

  res = await api(base, 'GET', '/callouts');
  assert.equal(res.status, 200);
  assert.equal(res.data.rev, store.getRev());
  assert.deepEqual(res.data.callouts.map((item) => item.id), [decision.id, note.id]);

  res = await api(base, 'GET', '/callouts?agent=t9');
  assert.deepEqual(res.data.callouts.map((item) => item.id), [note.id]);
  res = await api(base, 'GET', '/callouts?card=cl-1');
  assert.deepEqual(res.data.callouts.map((item) => item.id), [decision.id, note.id]);
  res = await api(base, 'GET', '/callouts?limit=1');
  assert.deepEqual(res.data.callouts.map((item) => item.id), [decision.id]);
  res = await api(base, 'GET', '/callouts?limit=500');
  assert.equal(res.status, 200);
  res = await api(base, 'GET', '/callouts?pending=1');
  assert.deepEqual(res.data.callouts.map((item) => item.id), [decision.id, note.id]);

  res = await api(base, 'GET', '/callouts?card=CL-99');
  assert.equal(res.status, 404);
  assert.equal(res.data.error.code, 'not_found');
  for (const query of ['pending=0', 'pending=yes', 'limit=0', 'limit=501', 'limit=abc']) {
    res = await api(base, 'GET', `/callouts?${query}`);
    assert.equal(res.status, 400, query);
    assert.equal(res.data.error.code, 'invalid');
  }

  res = await api(base, 'POST', '/callouts', {
    json: { kind: 'note', agent: 't9', title: 'x', card: 'CL-99' },
  });
  assert.equal(res.status, 404);
  assert.equal(res.data.error.code, 'not_found');
  res = await api(base, 'POST', '/callouts', { json: { kind: 'note', agent: 't9' } });
  assert.equal(res.status, 400);

  res = await api(base, 'PATCH', `/callouts/${note.id}`, { json: { read: true } });
  assert.equal(res.status, 200);
  assert.equal(typeof res.data.read_at, 'number');
  const revAfterRead = store.getRev();
  res = await api(base, 'PATCH', `/callouts/${note.id}`, { json: { read: true } });
  assert.equal(res.status, 200);
  assert.equal(store.getRev(), revAfterRead);
  res = await api(base, 'PATCH', `/callouts/${note.id}`, { json: { closed: true } });
  assert.equal(res.status, 400);
  assert.equal(res.data.error.code, 'invalid');
  res = await api(base, 'PATCH', `/callouts/${note.id}`, { json: { answer: 'x' } });
  assert.equal(res.status, 400);
  res = await api(base, 'PATCH', `/callouts/${note.id}`, { json: {} });
  assert.equal(res.status, 400);
  res = await api(base, 'PATCH', '/callouts/9999', { json: { read: true } });
  assert.equal(res.status, 404);
  res = await api(base, 'PATCH', '/callouts/abc', { json: { read: true } });
  assert.equal(res.status, 404);

  res = await api(base, 'PATCH', `/callouts/${decision.id}`, { json: { answer: 'Yes  ' } });
  assert.equal(res.status, 200);
  assert.equal(res.data.answer, 'Yes');
  assert.equal(typeof res.data.closed_at, 'number');
  assert.equal(typeof res.data.read_at, 'number');
  res = await api(base, 'PATCH', `/callouts/${decision.id}`, { json: { answer: 'Again' } });
  assert.equal(res.status, 409);
  assert.equal(res.data.error.code, 'conflict');
  res = await api(base, 'PATCH', `/callouts/${decision.id}`, { json: { closed: false } });
  assert.equal(res.status, 400);

  const note2 = store.addCallout({ kind: 'note', agent: 't9', title: 'Unread 1' });
  const note3 = store.addCallout({ kind: 'note', agent: 't4', title: 'Unread 2' });
  res = await api(base, 'POST', '/callouts/read', { json: { agent: 't9' } });
  assert.equal(res.status, 200);
  assert.deepEqual(res.data, { read: 1 });
  assert.notEqual(store.getCallout(note2.id).read_at, null);
  assert.equal(store.getCallout(note3.id).read_at, null);
  res = await api(base, 'POST', '/callouts/read', { json: {} });
  assert.equal(res.status, 200);
  assert.deepEqual(res.data, { read: 1 });
  assert.notEqual(store.getCallout(note3.id).read_at, null);
  const revBeforeNoop = store.getRev();
  res = await api(base, 'POST', '/callouts/read', { json: {} });
  assert.deepEqual(res.data, { read: 0 });
  assert.equal(store.getRev(), revBeforeNoop);
  res = await api(base, 'POST', '/callouts/read', { json: { agent: 'a\nb' } });
  assert.equal(res.status, 400);
  res = await api(base, 'POST', '/callouts/read', { json: { extra: 1 } });
  assert.equal(res.status, 400);

  res = await api(base, 'DELETE', '/callouts');
  assert.equal(res.status, 405);
  assert.equal(res.headers.get('allow'), 'GET, POST');
  res = await api(base, 'GET', '/callouts/read');
  assert.equal(res.status, 405);
  assert.equal(res.headers.get('allow'), 'POST');
  res = await api(base, 'POST', `/callouts/${note.id}`, { json: {} });
  assert.equal(res.status, 405);
  assert.equal(res.headers.get('allow'), 'PATCH');
  res = await api(base, 'DELETE', `/callouts/${note.id}`);
  assert.equal(res.status, 405);
  assert.equal(res.headers.get('allow'), 'PATCH');
});

test('callout options: POST, list and card responses, and validation', async (t) => {
  const { base } = await startHttp(t);
  const board = await api(base, 'POST', '/projects', { json: { name: 'Choices', key: 'CH' } });
  const columnId = board.data.columns[0].id;
  await api(base, 'POST', `/columns/${columnId}/cards`, { json: { title: 'Card' } });

  let res = await api(base, 'POST', '/callouts', {
    json: {
      kind: 'decision',
      agent: 't9',
      title: 'Pick one',
      body: 'Details',
      card: 'ch-1',
      options: ['  Keep  ', 'Drop'],
    },
  });
  assert.equal(res.status, 201);
  assert.deepEqual(res.data.options, ['Keep', 'Drop']);
  const id = res.data.id;

  res = await api(base, 'GET', '/callouts');
  assert.deepEqual(res.data.callouts.find((item) => item.id === id).options, ['Keep', 'Drop']);
  res = await api(base, 'GET', '/cards/CH-1');
  assert.deepEqual(res.data.callouts.find((item) => item.id === id).options, ['Keep', 'Drop']);

  res = await api(base, 'POST', '/callouts', {
    json: { kind: 'decision', agent: 't9', title: 'No options', options: null },
  });
  assert.equal(res.status, 201);
  assert.equal(res.data.options, null);

  res = await api(base, 'POST', '/callouts', {
    json: { kind: 'note', agent: 't9', title: 'Note', options: ['A', 'B'] },
  });
  assert.equal(res.status, 400);
  assert.equal(res.data.error.code, 'invalid');

  res = await api(base, 'POST', '/callouts', {
    json: { kind: 'decision', agent: 't9', title: 'One', options: ['A'] },
  });
  assert.equal(res.status, 400);
  assert.equal(res.data.error.code, 'invalid');

  res = await api(base, 'PATCH', `/callouts/${id}`, { json: { options: ['A', 'B'] } });
  assert.equal(res.status, 400);
  assert.equal(res.data.error.code, 'invalid');
});

test('callout multiple: POST, list and card responses, and validation', async (t) => {
  const { base } = await startHttp(t);
  const board = await api(base, 'POST', '/projects', { json: { name: 'Several', key: 'SV' } });
  const columnId = board.data.columns[0].id;
  await api(base, 'POST', `/columns/${columnId}/cards`, { json: { title: 'Card' } });

  let res = await api(base, 'POST', '/callouts', {
    json: {
      kind: 'decision',
      agent: 't9',
      title: 'Pick some',
      card: 'sv-1',
      options: ['Keep', 'Drop', 'Wait'],
      multiple: true,
    },
  });
  assert.equal(res.status, 201);
  assert.equal(res.data.multiple, true);
  const id = res.data.id;

  res = await api(base, 'GET', '/callouts');
  assert.equal(res.data.callouts.find((item) => item.id === id).multiple, true);
  res = await api(base, 'GET', '/cards/SV-1');
  assert.equal(res.data.callouts.find((item) => item.id === id).multiple, true);
  res = await api(base, 'PATCH', `/callouts/${id}`, { json: { answer: 'Keep, Wait' } });
  assert.equal(res.status, 200);
  assert.equal(res.data.multiple, true);
  assert.equal(res.data.answer, 'Keep, Wait');

  res = await api(base, 'POST', '/callouts', {
    json: { kind: 'note', agent: 't9', title: 'Note' },
  });
  assert.equal(res.status, 201);
  assert.equal(res.data.multiple, false);

  for (const json of [
    { kind: 'note', agent: 't9', title: 'Note', multiple: true },
    { kind: 'decision', agent: 't9', title: 'Bare', multiple: true },
    { kind: 'decision', agent: 't9', title: 'Type', options: ['A', 'B'], multiple: 'true' },
  ]) {
    res = await api(base, 'POST', '/callouts', { json });
    assert.equal(res.status, 400);
    assert.equal(res.data.error.code, 'invalid');
  }

  res = await api(base, 'PATCH', `/callouts/${id}`, { json: { multiple: false } });
  assert.equal(res.status, 400);
  assert.equal(res.data.error.code, 'invalid');
});

test('feature routes and features on boards and cards', async (t) => {
  const { base, store } = await startHttp(t);
  const board = store.createProject({ name: 'Features', key: 'FT' });
  store.createCard(board.columns[0].id, { title: 'First' });

  let res = await api(base, 'POST', '/projects/ft/features', {
    json: { slug: 'phone-backgrounds', title: 'Phone backgrounds' },
  });
  assert.equal(res.status, 201);
  const feature = res.data;
  assert.deepEqual(feature, {
    id: feature.id,
    slug: 'phone-backgrounds',
    title: 'Phone backgrounds',
    archived: false,
    state: 'no_cards',
    cards: [],
    open: 0,
    last_activity: null,
    created_at: feature.created_at,
    updated_at: feature.updated_at,
  });

  res = await api(base, 'POST', '/projects/FT/features', { json: { slug: 'phone-backgrounds', title: 'Again' } });
  assert.equal(res.status, 409);
  assert.equal(res.data.error.code, 'conflict');
  res = await api(base, 'POST', '/projects/FT/features', { json: { slug: 'Bad Slug', title: 'X' } });
  assert.equal(res.status, 400);
  res = await api(base, 'POST', '/projects/NOPE/features', { json: { slug: 'x', title: 'X' } });
  assert.equal(res.status, 404);
  res = await api(base, 'GET', '/projects/FT/features');
  assert.equal(res.status, 405);
  assert.equal(res.headers.get('allow'), 'POST');

  res = await api(base, 'PATCH', '/cards/ft-1', { json: { features: ['phone-backgrounds'] } });
  assert.equal(res.status, 200);
  assert.deepEqual(res.data.features, ['phone-backgrounds']);
  assert.equal(res.data.rev, 1);
  res = await api(base, 'PATCH', '/cards/FT-1', { json: { features: ['missing'] } });
  assert.equal(res.status, 404);
  assert.equal(res.data.error.message, 'Feature missing was not found in project FT. Create it with create_feature first.');

  res = await api(base, 'GET', '/projects/FT');
  assert.deepEqual(res.data.columns[0].cards[0].features, ['phone-backgrounds']);
  assert.equal(res.data.features.length, 1);
  assert.equal(res.data.features[0].state, 'active');
  assert.deepEqual(res.data.features[0].cards, ['FT-1']);
  assert.equal(res.data.features[0].open, 1);
  assert.equal(typeof res.data.features[0].last_activity, 'number');
  assert.equal('archived_features' in res.data, false);
  res = await api(base, 'GET', '/cards/FT-1');
  assert.deepEqual(res.data.features, ['phone-backgrounds']);

  res = await api(base, 'PATCH', `/features/${feature.id}`, { json: { title: 'Backgrounds' } });
  assert.equal(res.status, 200);
  assert.equal(res.data.title, 'Backgrounds');
  res = await api(base, 'PATCH', `/features/${feature.id}`, { json: { archived: true } });
  assert.equal(res.data.archived, true);
  res = await api(base, 'GET', '/projects/FT?archived=1');
  assert.deepEqual(res.data.features, []);
  assert.deepEqual(res.data.archived_features.map((item) => item.slug), ['phone-backgrounds']);
  assert.deepEqual(res.data.columns[0].cards[0].features, []);
  res = await api(base, 'PATCH', `/features/${feature.id}`, { json: { archived: false } });
  assert.equal(res.data.archived, false);
  res = await api(base, 'PATCH', `/features/${feature.id}`, { json: {} });
  assert.equal(res.status, 400);
  res = await api(base, 'PATCH', `/features/${feature.id}`, { json: { slug: 'renamed' } });
  assert.equal(res.status, 400);
  res = await api(base, 'GET', `/features/${feature.id}`);
  assert.equal(res.status, 405);
  assert.equal(res.headers.get('allow'), 'PATCH, DELETE');

  res = await api(base, 'DELETE', `/features/${feature.id}`);
  assert.equal(res.status, 204);
  res = await api(base, 'DELETE', `/features/${feature.id}`);
  assert.equal(res.status, 404);
  res = await api(base, 'PATCH', '/features/abc', { json: { title: 'X' } });
  assert.equal(res.status, 404);
  res = await api(base, 'GET', '/cards/FT-1');
  assert.deepEqual(res.data.features, []);
});

test('item routes, REST actors and the item summary and tag shapes', async (t) => {
  const { base } = await startHttp(t);
  let res = await api(base, 'POST', '/projects', { json: { name: 'Checklist' } });
  const board = res.data;
  const projectId = board.project.id;
  const todo = board.columns[0].id;
  const doing = board.columns[1].id;

  res = await api(base, 'POST', `/columns/${todo}/cards`, {
    json: {
      title: 'With items',
      items: [
        { text: 'Step one' },
        { text: 'Run tests', kind: 'check' },
        { text: 'Phone check', kind: 'human_check' },
      ],
    },
  });
  assert.equal(res.status, 201);
  const card = res.data;
  assert.deepEqual(
    card.items.map((item) => [item.position, item.kind, item.state, item.note, item.done_by, item.done_at]),
    [
      [0, 'todo', 'open', null, null, null],
      [1, 'check', 'open', null, null, null],
      [2, 'human_check', 'open', null, null, null],
    ],
  );
  assert.deepEqual(
    card.events.map((event) => [event.kind, event.actor, event.detail]),
    [['created', 'user', null]],
  );
  assert.deepEqual(card.tags, []);
  const [step, check, human] = card.items;

  res = await api(base, 'GET', `/projects/${projectId}`);
  let summary = res.data.columns[0].cards[0];
  assert.deepEqual(summary.items, { done: 0, total: 3 });
  assert.deepEqual(summary.tags, []);

  res = await api(base, 'POST', `/cards/${card.id}/items`, {
    json: { items: [{ text: 'One more' }] },
  });
  assert.equal(res.status, 201);
  assert.equal(res.data.items.length, 4);
  assert.equal(res.data.events.length, 1);
  const extra = res.data.items[3];
  assert.equal(extra.position, 3);

  res = await api(base, 'PATCH', `/items/${check.id}`, {
    json: { state: 'done', note: 'node --test' },
  });
  assert.equal(res.status, 200);
  const checkItem = res.data.items.find((item) => item.id === check.id);
  assert.equal(checkItem.state, 'done');
  assert.equal(checkItem.note, 'node --test');
  assert.equal(checkItem.done_by, 'user');
  assert.equal(typeof checkItem.done_at, 'number');
  assert.deepEqual(
    [res.data.events.at(-1).kind, res.data.events.at(-1).actor, res.data.events.at(-1).detail],
    ['item_done', 'user', { item: check.id, text: 'Run tests' }],
  );

  // Over REST a note is optional for skipping.
  res = await api(base, 'PATCH', `/items/${step.id}`, { json: { state: 'skipped' } });
  assert.equal(res.status, 200);
  let stepItem = res.data.items.find((item) => item.id === step.id);
  assert.equal(stepItem.state, 'skipped');
  assert.equal(stepItem.note, null);
  assert.equal(stepItem.done_by, 'user');
  assert.deepEqual(res.data.events.at(-1).detail, { item: step.id, text: 'Step one' });
  assert.equal(res.data.events.at(-1).kind, 'item_skipped');
  res = await api(base, 'PATCH', `/items/${extra.id}`, { json: { state: 'skipped' } });
  assert.equal(res.status, 200);

  // With only the human check open and an agent set, the tag appears.
  res = await api(base, 'PATCH', `/cards/${card.id}`, { json: { agent: 't9' } });
  assert.equal(res.status, 200);
  assert.deepEqual(res.data.tags, ['needs_verification']);
  assert.deepEqual(
    [res.data.events.at(-1).kind, res.data.events.at(-1).actor, res.data.events.at(-1).detail],
    ['claimed', 'user', { agent: 't9' }],
  );
  res = await api(base, 'GET', `/projects/${projectId}`);
  summary = res.data.columns[0].cards[0];
  assert.deepEqual(summary.items, { done: 3, total: 4 });
  assert.deepEqual(summary.tags, ['needs_verification']);

  // A decision callout adds the decision tag until it closes.
  res = await api(base, 'POST', '/callouts', {
    json: { kind: 'decision', agent: 't9', title: 'Pick one', card: card.id },
  });
  const decision = res.data;
  res = await api(base, 'GET', `/cards/${card.id}`);
  assert.deepEqual(res.data.tags, ['needs_verification', 'decision']);
  await api(base, 'PATCH', `/callouts/${decision.id}`, { json: { closed: true } });
  res = await api(base, 'GET', `/projects/${projectId}`);
  assert.deepEqual(res.data.columns[0].cards[0].tags, ['needs_verification']);

  // Reopening clears the note and closing fields, and writes its event.
  res = await api(base, 'PATCH', `/items/${check.id}`, { json: { state: 'open' } });
  assert.equal(res.status, 200);
  const reopened = res.data.items.find((item) => item.id === check.id);
  assert.equal(reopened.state, 'open');
  assert.equal(reopened.note, null);
  assert.equal(reopened.done_by, null);
  assert.equal(reopened.done_at, null);
  assert.deepEqual(
    [res.data.events.at(-1).kind, res.data.events.at(-1).actor, res.data.events.at(-1).detail],
    ['item_reopened', 'user', { item: check.id, text: 'Run tests' }],
  );
  assert.deepEqual(res.data.tags, []);

  // Editing and moving an item keeps done_by and adds no event.
  const eventCount = res.data.events.length;
  res = await api(base, 'PATCH', `/items/${extra.id}`, {
    json: { text: 'Extra edited', kind: 'check', position: 0 },
  });
  assert.equal(res.status, 200);
  assert.deepEqual(
    res.data.items.map((item) => [item.id, item.position]),
    [
      [extra.id, 0],
      [step.id, 1],
      [check.id, 2],
      [human.id, 3],
    ],
  );
  const moved = res.data.items.find((item) => item.id === extra.id);
  assert.equal(moved.text, 'Extra edited');
  assert.equal(moved.kind, 'check');
  assert.equal(moved.state, 'skipped');
  assert.equal(moved.done_by, 'user');
  assert.equal(res.data.events.length, eventCount);

  // A patch that changes nothing bumps no rev.
  const revNoop = (await api(base, 'GET', '/health')).data.rev;
  res = await api(base, 'PATCH', `/items/${check.id}`, { json: { state: 'open' } });
  assert.equal(res.status, 200);
  assert.equal((await api(base, 'GET', '/health')).data.rev, revNoop);
  assert.equal(res.data.events.length, eventCount);

  // Refusals and schema rules on the item routes.
  res = await api(base, 'PATCH', '/items/9999', { json: { state: 'done' } });
  assert.equal(res.status, 404);
  assert.equal(res.data.error.code, 'not_found');
  assert.equal(res.data.error.message, 'Item 9999 was not found.');
  res = await api(base, 'PATCH', `/items/${human.id}`, { json: { state: 'bad' } });
  assert.equal(res.status, 400);
  assert.equal(res.data.error.message, 'Item state must be open, done or skipped.');
  res = await api(base, 'PATCH', `/items/${human.id}`, { json: {} });
  assert.equal(res.status, 400);
  res = await api(base, 'PATCH', `/items/${human.id}`, { json: { extra: 1 } });
  assert.equal(res.status, 400);
  res = await api(base, 'POST', `/cards/${card.id}/items`, { json: { items: [] } });
  assert.equal(res.status, 400);
  assert.equal(res.data.error.message, 'Items must be a list of 1 to 50 items, each with a text.');
  res = await api(base, 'POST', `/cards/${card.id}/items`, { json: { items: [{ text: 'x', extra: 1 }] } });
  assert.equal(res.status, 400);
  res = await api(base, 'POST', `/cards/${card.id}/items`, {
    json: { items: Array.from({ length: 47 }, (_, i) => ({ text: `too many ${i}` })) },
  });
  assert.equal(res.status, 400);
  assert.equal(res.data.error.message, 'A card can have at most 50 checklist items.');
  res = await api(base, 'GET', `/cards/${card.id}/items`);
  assert.equal(res.status, 405);
  assert.equal(res.headers.get('allow'), 'POST');
  res = await api(base, 'GET', `/items/${human.id}`);
  assert.equal(res.status, 405);
  assert.equal(res.headers.get('allow'), 'PATCH, DELETE');

  // Delete renumbers the rest, then unknown item is not found.
  res = await api(base, 'DELETE', `/items/${human.id}`);
  assert.equal(res.status, 204);
  assert.equal(res.raw, '');
  res = await api(base, 'GET', `/cards/${card.id}`);
  assert.deepEqual(res.data.items.map((item) => [item.position, item.id]), [
    [0, extra.id],
    [1, step.id],
    [2, check.id],
  ]);
  res = await api(base, 'DELETE', `/items/${human.id}`);
  assert.equal(res.status, 404);

  // Move and archive events over REST carry actor user.
  res = await api(base, 'POST', `/cards/${card.id}/move`, { json: { column_id: doing } });
  assert.equal(res.status, 200);
  assert.deepEqual(
    [res.data.events.at(-1).kind, res.data.events.at(-1).actor, res.data.events.at(-1).detail],
    ['moved', 'user', { from: 'To do', to: 'In progress' }],
  );
  res = await api(base, 'PATCH', `/cards/${card.id}`, { json: { archived: true } });
  assert.equal(res.status, 200);
  const archiveKinds = res.data.events.slice(-2).map((event) => event.kind).sort();
  assert.deepEqual(archiveKinds, ['archived', 'released']);
  assert.equal(res.data.events.at(-1).actor, 'user');
  res = await api(base, 'PATCH', `/cards/${card.id}`, { json: { archived: false } });
  assert.equal(res.data.events.at(-1).kind, 'restored');
  assert.equal(res.data.events.at(-1).actor, 'user');

  // Deleting a column with move_to writes moved for its cards with actor user.
  const extraCard = await api(base, 'POST', `/columns/${doing}/cards`, { json: { title: 'Moved' } });
  res = await api(base, 'DELETE', `/columns/${doing}?move_to=${todo}`);
  assert.equal(res.status, 204);
  res = await api(base, 'GET', `/cards/${projectId}-2`);
  assert.equal(res.status, 200);
  assert.deepEqual(
    [res.data.events.at(-1).kind, res.data.events.at(-1).actor, res.data.events.at(-1).detail],
    ['moved', 'user', { from: 'In progress', to: 'To do' }],
  );
  assert.equal(extraCard.status, 201);
});

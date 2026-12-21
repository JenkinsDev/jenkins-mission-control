import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { WebSocket } from 'ws';
import { openStore } from '../src/server/store.mjs';
import { addDevice } from '../src/server/auth.mjs';
import { createKanbanClient } from '../src/server/kanban.mjs';
import { createBridgeServer } from '../src/server/server.mjs';

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'mc-bridge-kanban-'));
}

async function startFakeKanban() {
  let rev = 1;
  const requests = [];
  const pending = new Set();
  function setRev(next) {
    rev = next;
    for (const entry of [...pending]) {
      if (entry.since !== rev) {
        pending.delete(entry);
        entry.res.writeHead(200, { 'content-type': 'application/json' });
        entry.res.end(JSON.stringify({ rev }));
      }
    }
  }
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      const url = new URL(req.url, 'http://127.0.0.1');
      requests.push({
        method: req.method,
        url: req.url,
        headers: { ...req.headers },
        body: raw,
      });
      if (req.method === 'GET' && url.pathname === '/health') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ name: 'mc-kanban', version: '1', rev }));
        return;
      }
      if (req.method === 'GET' && url.pathname === '/changes') {
        const sinceRaw = url.searchParams.get('since');
        const since = sinceRaw === null ? null : Number(sinceRaw);
        if (since === null || since !== rev) {
          res.writeHead(200, { 'content-type': 'application/json' });
          res.end(JSON.stringify({ rev }));
          return;
        }
        const entry = { since, res };
        pending.add(entry);
        res.on('close', () => pending.delete(entry));
        return;
      }
      if (req.method === 'DELETE') {
        res.writeHead(204);
        res.end();
        return;
      }
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(
        JSON.stringify({
          method: req.method,
          path: url.pathname + url.search,
          body: raw ? JSON.parse(raw) : null,
        }),
      );
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  return {
    port,
    requests,
    setRev,
    rev: () => rev,
    async close() {
      for (const entry of pending) entry.res.destroy();
      pending.clear();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

function makeFakes() {
  const stateListeners = new Set();
  const hc = {
    onState(fn) {
      stateListeners.add(fn);
      fn({ spaces: [], terminals: [], starters: [] });
      return () => stateListeners.delete(fn);
    },
    onTerminal: () => () => {},
    agent: {},
    terminal: {},
    space: {},
    tab: {},
    folders: {},
  };
  return {
    hc,
    chat: {
      open: async () => ({ chat: 'c', items: [], more: false, source: 'x' }),
      older: async () => ({ items: [], more: false }),
      item: async () => ({}),
      close: async () => ({}),
      onItems: () => () => {},
    },
  };
}

async function connect(port, token) {
  const ws = new WebSocket(`ws://localhost:${port}/ws`, {
    headers: { Host: `localhost:${port}`, Authorization: `Bearer ${token}` },
  });
  await new Promise((resolve, reject) => {
    ws.once('open', resolve);
    ws.once('error', reject);
  });
  const pending = new Map();
  const events = [];
  ws.on('message', (data, isBinary) => {
    if (isBinary) return;
    const message = JSON.parse(Buffer.from(data).toString('utf8'));
    if (message.id !== undefined && pending.has(message.id)) {
      const entry = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) entry.reject(Object.assign(new Error(message.error.message), { code: message.error.code }));
      else entry.resolve(message.result);
    } else if (message.event !== undefined) {
      events.push(message);
    }
  });
  let nextId = 1;
  return {
    ws,
    events,
    request(method, params) {
      const id = nextId;
      nextId += 1;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          pending.delete(id);
          reject(new Error(`timeout waiting for ${method}`));
        }, 3000);
        pending.set(id, {
          resolve: (value) => {
            clearTimeout(timer);
            resolve(value);
          },
          reject: (err) => {
            clearTimeout(timer);
            reject(err);
          },
        });
        ws.send(JSON.stringify({ id, method, params }));
      });
    },
    async waitFor(predicate, timeoutMs = 2000) {
      const started = Date.now();
      while (!predicate()) {
        if (Date.now() - started > timeoutMs) throw new Error('timed out waiting');
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
    },
    async close() {
      ws.close();
      await new Promise((resolve) => ws.once('close', resolve));
    },
  };
}

test('kanban pass-through allows only REST routes with localhost Host and no Origin', async () => {
  const fake = await startFakeKanban();
  const dir = tempDir();
  const store = openStore({ dir });
  const { hc, chat } = makeFakes();
  const kanban = createKanbanClient({ port: fake.port, retryMs: 20 });
  const bridge = createBridgeServer({
    store,
    hc,
    chat,
    kanban,
    usage: { get: () => null, stop() {} },
    pusher: null,
    dev: true,
  });
  await new Promise((resolve) => bridge.server.listen(0, '127.0.0.1', resolve));
  const port = bridge.server.address().port;
  const { token } = addDevice(store, { name: 'test' });
  const client = await connect(port, token);
  try {
    await client.waitFor(() => kanban.isAvailable());
    await client.waitFor(() => fake.requests.some((r) => r.url.startsWith('/changes?since=1')));

    const state = await client.request('state.subscribe');
    assert.equal(state.kanban.available, true);

    const projects = await client.request('kanban.request', {
      method: 'GET',
      path: '/projects?archived=1',
    });
    assert.deepEqual(projects, {
      status: 200,
      body: { method: 'GET', path: '/projects?archived=1', body: null },
    });

    const created = await client.request('kanban.request', {
      method: 'POST',
      path: '/cards/MC-1/notes',
      body: { author: 'me', body: 'hi' },
    });
    assert.equal(created.status, 200);
    assert.deepEqual(created.body.body, { author: 'me', body: 'hi' });

    const removed = await client.request('kanban.request', {
      method: 'DELETE',
      path: '/notes/3',
    });
    assert.deepEqual(removed, { status: 204, body: null });

    for (const capture of fake.requests) {
      assert.equal(capture.headers.host, `127.0.0.1:${fake.port}`);
      assert.equal(capture.headers.origin, undefined);
    }
    const noteRequest = fake.requests.find((r) => r.url === '/cards/MC-1/notes');
    assert.equal(noteRequest.headers['content-type'], 'application/json');
    assert.deepEqual(JSON.parse(noteRequest.body), { author: 'me', body: 'hi' });

    const itemsAdded = await client.request('kanban.request', {
      method: 'POST',
      path: '/cards/MC-1/items',
      body: { items: [{ text: 'Check the bridge' }] },
    });
    assert.equal(itemsAdded.status, 200);
    assert.deepEqual(itemsAdded.body.body, { items: [{ text: 'Check the bridge' }] });
    const itemPatched = await client.request('kanban.request', {
      method: 'PATCH',
      path: '/items/9',
      body: { state: 'done' },
    });
    assert.equal(itemPatched.status, 200);
    assert.deepEqual(itemPatched.body.body, { state: 'done' });
    const itemRemoved = await client.request('kanban.request', {
      method: 'DELETE',
      path: '/items/9',
    });
    assert.deepEqual(itemRemoved, { status: 204, body: null });
    const itemRequests = [
      fake.requests.find((r) => r.method === 'POST' && r.url === '/cards/MC-1/items'),
      fake.requests.find((r) => r.method === 'PATCH' && r.url === '/items/9'),
      fake.requests.find((r) => r.method === 'DELETE' && r.url === '/items/9'),
    ];
    for (const capture of itemRequests) {
      assert.ok(capture);
      assert.equal(capture.headers.host, `127.0.0.1:${fake.port}`);
      assert.equal(capture.headers.origin, undefined);
    }

    const callouts = await client.request('kanban.request', {
      method: 'GET',
      path: '/callouts?limit=50',
    });
    assert.equal(callouts.status, 200);
    const answered = await client.request('kanban.request', {
      method: 'PATCH',
      path: '/callouts/7',
      body: { answer: 'Yes' },
    });
    assert.equal(answered.status, 200);
    const allRead = await client.request('kanban.request', { method: 'POST', path: '/callouts/read', body: {} });
    assert.equal(allRead.status, 200);

    const feature = await client.request('kanban.request', {
      method: 'POST',
      path: '/projects/MC/features',
      body: { slug: 'phone-backgrounds', title: 'Phone backgrounds' },
    });
    assert.equal(feature.status, 200);
    assert.deepEqual(feature.body.body, { slug: 'phone-backgrounds', title: 'Phone backgrounds' });
    const restored = await client.request('kanban.request', {
      method: 'PATCH',
      path: '/features/4',
      body: { archived: false },
    });
    assert.equal(restored.status, 200);
    const featureGone = await client.request('kanban.request', { method: 'DELETE', path: '/features/4' });
    assert.deepEqual(featureGone, { status: 204, body: null });
    assert.ok(fake.requests.some((r) => r.method === 'POST' && r.url === '/projects/MC/features'));
    assert.ok(fake.requests.some((r) => r.method === 'PATCH' && r.url === '/features/4'));
    assert.ok(fake.requests.some((r) => r.method === 'DELETE' && r.url === '/features/4'));

    const before = fake.requests.length;
    for (const attempt of [
      { method: 'POST', path: '/mcp', body: { jsonrpc: '2.0', id: 1, method: 'ping' } },
      { method: 'GET', path: '/mcp' },
      { method: 'GET', path: '/admin' },
      { method: 'GET', path: 'http://evil/health' },
      { method: 'GET', path: '/projects/../mcp' },
      { method: 'GET', path: '/projects?foo=1' },
      { method: 'get', path: '/projects' },
      { method: 'GET', path: '/features/4' },
      { method: 'POST', path: '/features' },
      { method: 'GET', path: '/projects/MC/features' },
      { method: 'DELETE', path: '/features/4?force=1' },
      { method: 'GET', path: '/cards/MC-1/items' },
      { method: 'POST', path: '/items/9' },
      { method: 'GET', path: '/items/9' },
    ]) {
      await assert.rejects(
        client.request('kanban.request', attempt),
        (err) => err.code === 'not_found' || err.code === 'invalid',
        JSON.stringify(attempt),
      );
    }
    assert.equal(fake.requests.length, before);

    const initialChanges = fake.requests.filter((r) => r.url === '/changes?since=1');
    assert.ok(initialChanges.length >= 1);
    fake.setRev(2);
    await client.waitFor(() =>
      client.events.some((event) => event.event === 'kanban' && event.data.rev === 2),
    );
    await client.waitFor(() => fake.requests.some((r) => r.url === '/changes?since=2'));
    fake.setRev(5);
    await client.waitFor(() =>
      client.events.some((event) => event.event === 'kanban' && event.data.rev === 5),
    );
    for (const event of client.events.filter((entry) => entry.event === 'kanban')) {
      assert.deepEqual(Object.keys(event.data), ['rev']);
    }
    for (const capture of fake.requests) {
      assert.equal(capture.headers.host, `127.0.0.1:${fake.port}`);
      assert.equal(capture.headers.origin, undefined);
    }
  } finally {
    await client.close();
    await bridge.shutdown();
    await new Promise((resolve) => bridge.server.close(resolve));
    await fake.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

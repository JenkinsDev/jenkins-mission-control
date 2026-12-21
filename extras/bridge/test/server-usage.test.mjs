import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { WebSocket } from 'ws';
import { openStore } from '../src/server/store.mjs';
import { addDevice } from '../src/server/auth.mjs';
import { createUsage } from '../src/server/usage.mjs';
import { createBridgeServer } from '../src/server/server.mjs';

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'mc-bridge-usage-'));
}

function fakeHc() {
  return {
    onState(fn) {
      fn({ spaces: [], terminals: [], starters: [] });
      return () => {};
    },
    onTerminal: () => () => {},
    agent: {},
    terminal: {},
    space: {},
    tab: {},
    folders: {},
  };
}

test('usage reader reads the file and reports missing or malformed files as null', async () => {
  const dir = tempDir();
  const file = path.join(dir, 'usage.json');
  const events = [];
  const usage = createUsage({
    path: file,
    intervalMs: 30,
    onChange: () => events.push('change'),
    run: async () => {},
  });
  try {
    assert.equal(usage.get(), null);
    usage.start();
    fs.writeFileSync(file, JSON.stringify({ used: 12 }));
    await new Promise((resolve) => setTimeout(resolve, 120));
    assert.deepEqual(usage.get(), { used: 12 });
    assert.ok(events.length >= 1);
    const before = events.length;
    fs.writeFileSync(file, '{bad');
    await new Promise((resolve) => setTimeout(resolve, 120));
    assert.equal(usage.get(), null);
    assert.ok(events.length > before);
  } finally {
    usage.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('usage.get and the usage event work through the socket', async () => {
  const dir = tempDir();
  const usagePath = path.join(dir, 'usage.json');
  fs.writeFileSync(usagePath, '{bad');
  const store = openStore({ dir: path.join(dir, 'state') });
  const bridge = createBridgeServer({
    store,
    hc: fakeHc(),
    chat: {
      open: async () => ({ chat: 'c', items: [], more: false, source: 'x' }),
      older: async () => ({ items: [], more: false }),
      item: async () => ({}),
      close: async () => ({}),
      onItems: () => () => {},
    },
    kanban: {
      start() {},
      stop: async () => {},
      isAvailable: () => false,
      request: async () => ({ status: 200, body: {} }),
    },
    usagePath,
    pusher: null,
    dev: true,
  });
  await new Promise((resolve) => bridge.server.listen(0, '127.0.0.1', resolve));
  const port = bridge.server.address().port;
  const { token } = addDevice(store, { name: 'test' });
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
      if (message.error) entry.reject(new Error(message.error.message));
      else entry.resolve(message.result);
    } else if (message.event !== undefined) {
      events.push(message);
    }
  });
  let nextId = 1;
  function request(method, params) {
    const id = nextId;
    nextId += 1;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error('timeout'));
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
  }
  async function waitFor(fn, timeoutMs = 2000) {
    const started = Date.now();
    while (!fn()) {
      if (Date.now() - started > timeoutMs) throw new Error('timed out');
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  }
  try {
    assert.equal(await request('usage.get'), null);
    fs.writeFileSync(usagePath, JSON.stringify({ total: 5, days: [] }));
    await waitFor(() => events.some((event) => event.event === 'usage'));
    assert.deepEqual(events.find((event) => event.event === 'usage').data, {});
    assert.deepEqual(await request('usage.get'), { total: 5, days: [] });

    const firstCount = events.filter((event) => event.event === 'usage').length;
    fs.writeFileSync(usagePath, JSON.stringify({ total: 9, days: [1] }));
    await waitFor(
      () => events.filter((event) => event.event === 'usage').length > firstCount,
    );
    assert.deepEqual(await request('usage.get'), { total: 9, days: [1] });
  } finally {
    ws.close();
    await new Promise((resolve) => ws.once('close', resolve));
    await bridge.shutdown();
    await new Promise((resolve) => bridge.server.close(resolve));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

const T0_SEC = 1_000_000_000;
const T0 = T0_SEC * 1000;

function writeUsageFile(dir, value) {
  const file = path.join(dir, 'usage.json');
  fs.writeFileSync(file, JSON.stringify(value));
  fs.utimesSync(file, T0_SEC, T0_SEC);
  return file;
}

function writeCollector(dir) {
  const collector = path.join(dir, 'collect.mjs');
  fs.writeFileSync(collector, '');
  return collector;
}

test('a stale usage file starts exactly one run, even across overlapping get calls', () => {
  const dir = tempDir();
  const file = writeUsageFile(dir, { used: 1 });
  const collector = writeCollector(dir);
  const calls = [];
  let resolveRun;
  const run = (collectorPath) => {
    calls.push(collectorPath);
    return new Promise((resolve) => {
      resolveRun = resolve;
    });
  };
  const usage = createUsage({
    path: file,
    collector,
    now: () => T0 + 120000,
    run,
  });
  try {
    for (let i = 0; i < 3; i += 1) {
      const result = usage.get();
      assert.deepEqual(result, { used: 1 });
    }
    assert.equal(calls.length, 1);
    assert.equal(calls[0], collector);
  } finally {
    resolveRun?.();
    usage.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a fresh usage file starts no run', () => {
  const dir = tempDir();
  const file = writeUsageFile(dir, { used: 2 });
  const collector = writeCollector(dir);
  let calls = 0;
  const usage = createUsage({
    path: file,
    collector,
    now: () => T0 + 30000,
    run: () => {
      calls += 1;
      return Promise.resolve();
    },
  });
  try {
    const result = usage.get();
    assert.deepEqual(result, { used: 2 });
    assert.equal(calls, 0);
  } finally {
    usage.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a failed run waits maxAgeMs before the next try', async () => {
  const dir = tempDir();
  const file = writeUsageFile(dir, { used: 3 });
  const collector = writeCollector(dir);
  let clock = T0 + 120000;
  let calls = 0;
  const logs = [];
  const run = async () => {
    calls += 1;
    if (calls === 1) throw new Error('boom');
  };
  const usage = createUsage({
    path: file,
    collector,
    now: () => clock,
    run,
    log: (message) => logs.push(message),
  });
  try {
    assert.deepEqual(usage.get(), { used: 3 });
    assert.equal(calls, 1);
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(logs.length, 1);

    clock += 60000;
    assert.deepEqual(usage.get(), { used: 3 });
    assert.equal(calls, 1);

    clock += 1;
    assert.deepEqual(usage.get(), { used: 3 });
    assert.equal(calls, 2);
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(logs.length, 1);
  } finally {
    usage.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a missing collector starts no run and get still returns the file', () => {
  const dir = tempDir();
  const file = writeUsageFile(dir, { used: 4 });
  const collector = path.join(dir, 'missing-collect.mjs');
  let calls = 0;
  const logs = [];
  const usage = createUsage({
    path: file,
    collector,
    now: () => T0 + 120000,
    run: () => {
      calls += 1;
      return Promise.resolve();
    },
    log: (message) => logs.push(message),
  });
  try {
    assert.deepEqual(usage.get(), { used: 4 });
    assert.deepEqual(usage.get(), { used: 4 });
    assert.equal(calls, 0);
    assert.equal(logs.length, 1);
  } finally {
    usage.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

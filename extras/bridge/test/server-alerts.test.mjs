import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { WebSocket } from 'ws';
import { openStore } from '../src/server/store.mjs';
import { addDevice } from '../src/server/auth.mjs';
import { createBridgeServer } from '../src/server/server.mjs';
import { buildAlerts, createAlertsWatcher } from '../src/server/alerts.mjs';

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'mc-bridge-alerts-'));
}

function terminal(overrides = {}) {
  return {
    address: 't1',
    parent: null,
    space: 's1',
    tab: 'tab1',
    name: 'Agent',
    title: 'Title',
    cwd: '/tmp',
    startedAt: 1000,
    program: 'claude',
    template: null,
    status: 'blocked',
    statusKind: null,
    message: null,
    progress: null,
    since: 100000,
    cols: 80,
    rows: 24,
    chat: 'claude',
    ...overrides,
  };
}

function stateOf(terminals, spaces = []) {
  return {
    at: 0,
    environment: { id: 'env', name: 'box', platform: 'darwin', version: '1' },
    spaces,
    terminals,
    starters: [],
    kanban: { available: true },
  };
}

test('buildAlerts: blocked and error are needs_you; done leads finished; done helpers ignored', () => {
  const now = 200000;
  const alerts = buildAlerts(
    stateOf([
      terminal({ address: 't1', name: 'Lead', status: 'blocked', since: 100000 }),
      terminal({ address: 't2', parent: 't1', name: 'Blocked helper', status: 'blocked', since: 110000 }),
      terminal({ address: 't3', parent: 't1', name: 'Errored helper', status: 'error', since: 120000 }),
      terminal({ address: 't4', name: 'Shipper', status: 'done', since: 130000 }),
      terminal({ address: 't5', parent: 't1', name: 'Done helper', status: 'done', since: 140000 }),
      terminal({ address: 't6', name: 'Working', status: 'working', since: 80000 }),
      terminal({ address: 't7', parent: 'gone', name: 'Former helper', status: 'done', since: 150000 }),
    ]),
    [],
    { now },
  );

  assert.deepEqual(
    alerts.map((alert) => alert.id),
    [
      't:t1:1000:needs_you:100000',
      't:t2:1000:needs_you:110000',
      't:t3:1000:needs_you:120000',
      't:t4:1000:finished:130000',
      't:t7:1000:finished:150000',
    ],
  );
  assert.deepEqual(alerts[0], {
    id: 't:t1:1000:needs_you:100000',
    kind: 'needs_you',
    terminal: 't1',
    callout: null,
    name: 'Lead',
    title: null,
    since: 100000,
  });
  assert.equal(alerts[3].kind, 'finished');
  assert.equal(alerts[3].name, 'Shipper');
});

test('buildAlerts: terminal alert waits 10 s; ids stay stable and are new on reopen', () => {
  const blocked = stateOf([terminal({ address: 'a', startedAt: 500, status: 'blocked', since: 100000 })]);
  assert.deepEqual(buildAlerts(blocked, [], { now: 109999 }), []);
  const first = buildAlerts(blocked, [], { now: 110000 });
  assert.equal(first.length, 1);
  assert.equal(first[0].id, 't:a:500:needs_you:100000');
  assert.equal(buildAlerts(blocked, [], { now: 120000 })[0].id, first[0].id);

  const done = stateOf([terminal({ address: 'a', startedAt: 500, status: 'done', since: 120000 })]);
  const finished = buildAlerts(done, [], { now: 130000 });
  assert.equal(finished[0].id, 't:a:500:finished:120000');
  const working = stateOf([terminal({ address: 'a', startedAt: 500, status: 'working', since: 125000 })]);
  assert.deepEqual(buildAlerts(working, [], { now: 130000 }), []);
  const reopened = stateOf([terminal({ address: 'a', startedAt: 500, status: 'done', since: 140000 })]);
  const again = buildAlerts(reopened, [], { now: 150000 });
  assert.equal(again[0].id, 't:a:500:finished:140000');
  assert.notEqual(again[0].id, finished[0].id);
});

test('buildAlerts: pending decision and note callouts, oldest first', () => {
  const callouts = [
    { id: 7, kind: 'decision', agent: 'agentA', title: 'Pick one', created_at: 200000, closed_at: null, read_at: null },
    { id: 8, kind: 'note', agent: 'agentB', title: 'FYI', created_at: 150000, closed_at: null, read_at: null },
    { id: 9, kind: 'decision', agent: 'agentC', title: 'Closed', created_at: 120000, closed_at: 130000, read_at: 130000 },
    { id: 10, kind: 'note', agent: 'agentD', title: 'Read', created_at: 110000, closed_at: null, read_at: 120000 },
  ];
  const alerts = buildAlerts(
    stateOf([terminal({ address: 'a', status: 'blocked', since: 100000 })]),
    callouts,
    { now: 500000 },
  );
  assert.deepEqual(
    alerts.map((alert) => alert.id),
    ['t:a:1000:needs_you:100000', 'c:8', 'c:7'],
  );
  assert.deepEqual(alerts[1], {
    id: 'c:8',
    kind: 'note',
    terminal: null,
    callout: 8,
    name: 'agentB',
    title: 'FYI',
    since: 150000,
  });
  assert.deepEqual(alerts[2], {
    id: 'c:7',
    kind: 'decision',
    terminal: null,
    callout: 7,
    name: 'agentA',
    title: 'Pick one',
    since: 200000,
  });
});

test('buildAlerts: a callout is named after its agent while that agent runs', () => {
  const callouts = [
    { id: 1, kind: 'decision', agent: 'a', title: 'Live', created_at: 200000, closed_at: null, read_at: null },
    { id: 2, kind: 'note', agent: 'gone', title: 'Ended', created_at: 210000, closed_at: null, read_at: null },
  ];
  const alerts = buildAlerts(
    stateOf([terminal({ address: 'a', name: 'Card work', status: 'working', since: 100000 })]),
    callouts,
    { now: 500000 },
  );
  assert.deepEqual(alerts.map((alert) => alert.name), ['Card work', 'gone']);
});

function makeClock(start = 1_700_000_000_000) {
  let time = start;
  let nextId = 1;
  const timers = new Map();
  function setTimeoutFn(fn, delay = 0) {
    const timer = {
      id: nextId,
      due: time + Math.max(0, Number(delay) || 0),
      fn,
      unrefd: false,
      unref() {
        this.unrefd = true;
      },
    };
    nextId += 1;
    timers.set(timer.id, timer);
    return timer;
  }
  function clearTimeoutFn(timer) {
    if (timer) timers.delete(timer.id);
  }
  async function flush() {
    for (let i = 0; i < 8; i += 1) await Promise.resolve();
  }
  async function advance(ms) {
    const target = time + ms;
    for (;;) {
      let next = null;
      for (const timer of timers.values()) {
        if (timer.due <= target && (!next || timer.due < next.due)) next = timer;
      }
      if (!next) break;
      timers.delete(next.id);
      time = next.due;
      next.fn();
      await flush();
    }
    time = target;
    await flush();
  }
  return { now: () => time, setTimeout: setTimeoutFn, clearTimeout: clearTimeoutFn, advance, flush, timers };
}

function makePusher({ available = true, outcomes = [] } = {}) {
  const calls = [];
  return {
    available,
    calls,
    async send(token, options) {
      calls.push({ token, ...options });
      const outcome = outcomes.length ? outcomes.shift() : 'sent';
      return typeof outcome === 'function' ? outcome(token, options) : outcome;
    },
  };
}

function makeFakeKanban() {
  const control = {
    callouts: [],
    fail: false,
    calls: [],
    isAvailable: () => !control.fail,
    async request(params) {
      control.calls.push(params);
      if (control.fail) throw new Error('kanban down');
      return { status: 200, body: { callouts: control.callouts.map((c) => ({ ...c })), rev: 1 } };
    },
  };
  return control;
}

function setupWatcher({ pusher = makePusher(), kanban = makeFakeKanban(), startTime = 1_700_000_000_000 } = {}) {
  const dir = tempDir();
  const store = openStore({ dir });
  const first = addDevice(store, { name: 'Phone one' });
  store.setPushToken(first.device.id, 'tok-1');
  const clock = makeClock(startTime);
  const watcher = createAlertsWatcher({
    store,
    kanban,
    pusher,
    environment: store.getEnvironment(),
    now: clock.now,
    setTimer: clock.setTimeout,
    clearTimer: clock.clearTimeout,
  });
  return {
    dir,
    store,
    clock,
    kanban,
    pusher,
    watcher,
    first,
    addPhone(name, token) {
      const added = addDevice(store, { name });
      if (token) store.setPushToken(added.device.id, token);
      return added;
    },
    async close() {
      watcher.stop();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

test('push trigger: high on added id, normal on removed id, one per registered device', async () => {
  const ctx = setupWatcher();
  try {
    ctx.addPhone('Phone two', 'tok-2');
    ctx.addPhone('Phone without token');
    ctx.watcher.setState(stateOf([]));
    ctx.watcher.start();
    await ctx.clock.flush();
    assert.equal(ctx.pusher.calls.length, 0);

    ctx.watcher.setState(stateOf([terminal({ address: 'a', status: 'blocked', since: ctx.clock.now() })]));
    await ctx.clock.flush();
    assert.equal(ctx.pusher.calls.length, 0);
    for (const timer of ctx.clock.timers.values()) assert.equal(timer.unrefd, true);

    await ctx.clock.advance(9999);
    assert.equal(ctx.pusher.calls.length, 0);
    await ctx.clock.advance(1);
    assert.equal(ctx.pusher.calls.length, 2);
    const environment = ctx.store.getEnvironment().id;
    assert.deepEqual(ctx.pusher.calls[0], { token: 'tok-1', environment, high: true });
    assert.deepEqual(ctx.pusher.calls[1], { token: 'tok-2', environment, high: true });

    ctx.watcher.setState(stateOf([terminal({ address: 'a', status: 'working', since: ctx.clock.now() })]));
    await ctx.clock.flush();
    assert.equal(ctx.pusher.calls.length, 2);
    await ctx.clock.advance(1000);
    assert.equal(ctx.pusher.calls.length, 4);
    assert.deepEqual(ctx.pusher.calls[2], { token: 'tok-1', environment, high: false });
    assert.deepEqual(ctx.pusher.calls[3], { token: 'tok-2', environment, high: false });
  } finally {
    await ctx.close();
  }
});

test('push trigger: changes within a second coalesce into one high push per device', async () => {
  const ctx = setupWatcher();
  try {
    ctx.watcher.setState(stateOf([]));
    ctx.watcher.start();
    ctx.watcher.setState(stateOf([terminal({ address: 'a', status: 'blocked', since: ctx.clock.now() })]));
    await ctx.clock.advance(10000);
    assert.equal(ctx.pusher.calls.length, 1);
    assert.equal(ctx.pusher.calls[0].high, true);

    ctx.watcher.setState(stateOf([terminal({ address: 'a', status: 'working', since: ctx.clock.now() })]));
    await ctx.clock.advance(100);
    ctx.watcher.setState(
      stateOf([
        terminal({ address: 'a', status: 'working', since: ctx.clock.now() }),
        terminal({ address: 'b', status: 'blocked', since: ctx.clock.now() - 20000 }),
      ]),
    );
    await ctx.clock.flush();
    assert.equal(ctx.pusher.calls.length, 1);
    await ctx.clock.advance(899);
    assert.equal(ctx.pusher.calls.length, 1);
    await ctx.clock.advance(1);
    assert.equal(ctx.pusher.calls.length, 2);
    assert.equal(ctx.pusher.calls[1].high, true);
    assert.equal(ctx.pusher.calls[1].token, 'tok-1');
  } finally {
    await ctx.close();
  }
});

test('push trigger: dropped token is removed, failed token is kept', async () => {
  const ctx = setupWatcher({ pusher: makePusher({ outcomes: ['dropped', 'failed'] }) });
  try {
    const second = ctx.addPhone('Phone two', 'tok-2');
    ctx.watcher.setState(stateOf([]));
    ctx.watcher.start();
    ctx.watcher.setState(stateOf([terminal({ address: 'a', status: 'blocked', since: ctx.clock.now() })]));
    await ctx.clock.advance(10000);
    assert.equal(ctx.pusher.calls.length, 2);

    const devices = ctx.store.listDevices();
    const first = devices.find((device) => device.id === ctx.first.device.id);
    const other = devices.find((device) => device.id === second.device.id);
    assert.equal('pushToken' in first, false);
    assert.equal(other.pushToken, 'tok-2');
    const raw = fs.readFileSync(path.join(ctx.dir, 'devices.json'), 'utf8');
    assert.ok(!raw.includes('tok-1'));
    assert.ok(raw.includes('tok-2'));
  } finally {
    await ctx.close();
  }
});

test('push trigger: no pushes when the pusher is unavailable', async () => {
  const pusher = makePusher({ available: false });
  const ctx = setupWatcher({ pusher });
  try {
    ctx.watcher.setState(stateOf([]));
    ctx.watcher.start();
    ctx.watcher.setState(stateOf([terminal({ address: 'a', status: 'blocked', since: ctx.clock.now() })]));
    await ctx.clock.advance(10000);
    assert.equal(pusher.calls.length, 0);
    assert.equal(ctx.watcher.getAlerts().length, 1);
    assert.equal(ctx.watcher.getAlerts()[0].id, 't:a:1000:needs_you:' + (ctx.clock.now() - 10000));
  } finally {
    await ctx.close();
  }
});

test('callouts follow kanban changes, and kanban down leaves terminal alerts working', async () => {
  const kanban = makeFakeKanban();
  kanban.fail = true;
  const ctx = setupWatcher({ kanban });
  try {
    const since = ctx.clock.now() - 20000;
    const blocked = stateOf([terminal({ address: 'a', status: 'blocked', since })]);
    ctx.watcher.setState(blocked);
    ctx.watcher.start();
    await ctx.clock.flush();
    assert.deepEqual(ctx.kanban.calls[0], { method: 'GET', path: '/callouts?pending=1' });
    assert.deepEqual(ctx.watcher.getAlerts().map((alert) => alert.id), [`t:a:1000:needs_you:${since}`]);

    kanban.fail = false;
    kanban.callouts = [
      { id: 4, kind: 'decision', agent: 'agentA', title: 'Choose', created_at: ctx.clock.now(), closed_at: null, read_at: null },
    ];
    ctx.watcher.kanbanChanged();
    await ctx.clock.flush();
    assert.deepEqual(ctx.watcher.getAlerts().map((alert) => alert.id).sort(), [`c:4`, `t:a:1000:needs_you:${since}`].sort());

    kanban.fail = true;
    kanban.callouts = [];
    ctx.watcher.kanbanChanged();
    await ctx.clock.flush();
    assert.deepEqual(ctx.watcher.getAlerts().map((alert) => alert.id), [`t:a:1000:needs_you:${since}`]);
  } finally {
    await ctx.close();
  }
});

function request(port, { method = 'GET', path: pathname = '/alerts', headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { hostname: '127.0.0.1', port, method, path: pathname, headers: { Host: `localhost:${port}`, ...headers } },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          const raw = Buffer.concat(chunks).toString('utf8');
          let body = null;
          if (raw.trim()) {
            try {
              body = JSON.parse(raw);
            } catch {
              body = raw;
            }
          }
          resolve({ status: res.statusCode, headers: res.headers, body });
        });
      },
    );
    req.on('error', reject);
    req.end();
  });
}

async function startBridge({
  pusher = null,
  now = Date.now,
  hcState = { spaces: [], terminals: [], starters: [] },
  kanban = null,
  dev = true,
  ownerLogin = null,
  magicDns = null,
} = {}) {
  const dir = tempDir();
  const store = openStore({ dir });
  const logs = [];
  const stateListeners = new Set();
  let currentState = hcState;
  const hc = {
    onState(fn) {
      stateListeners.add(fn);
      fn(currentState);
      return () => stateListeners.delete(fn);
    },
    emitState(next) {
      currentState = next;
      for (const fn of [...stateListeners]) fn(next);
    },
    onTerminal: () => () => {},
    agent: {},
    terminal: {},
    space: {},
    tab: {},
    folders: {},
  };
  const bridgeKanban = kanban ?? {
    handlers: null,
    start(handlers) {
      this.handlers = handlers;
    },
    stop: async () => {},
    isAvailable: () => true,
    request: async () => ({ status: 200, body: { callouts: [], rev: 1 } }),
  };
  const bridge = createBridgeServer({
    store,
    hc,
    chat: {
      open: async () => ({ chat: 'c1', items: [], more: false, source: 'x' }),
      older: async () => ({ items: [], more: false }),
      item: async () => ({}),
      close: async () => ({}),
      onItems: () => () => {},
    },
    kanban: bridgeKanban,
    usage: { get: () => null, stop() {} },
    pusher,
    dev,
    ownerLogin,
    magicDns,
    now,
    version: '0.1.0',
    log: (line) => logs.push(line),
  });
  await new Promise((resolve) => bridge.server.listen(0, '127.0.0.1', resolve));
  const port = bridge.server.address().port;
  const device = addDevice(store, { name: 'test phone' });
  return {
    dir,
    store,
    hc,
    bridge,
    port,
    logs,
    device: device.device,
    token: device.token,
    async close() {
      await bridge.shutdown();
      await new Promise((resolve) => bridge.server.close(resolve));
      fs.rmSync(dir, { recursive: true, force: true });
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
  ws.on('message', (data, isBinary) => {
    if (isBinary) return;
    const message = JSON.parse(Buffer.from(data).toString('utf8'));
    if (message.id !== undefined && pending.has(message.id)) {
      const entry = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) {
        entry.reject(Object.assign(new Error(message.error.message), { code: message.error.code }));
      } else {
        entry.resolve(message.result);
      }
    }
  });
  let nextId = 1;
  return {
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
    async close() {
      ws.close();
      await new Promise((resolve) => ws.once('close', resolve));
    },
  };
}

test('GET /alerts needs both locks and answers environment and alerts', async () => {
  const since = 180000;
  const ctx = await startBridge({
    pusher: null,
    now: () => 200000,
    hcState: stateOf([terminal({ address: 'a', name: 'Agent', status: 'blocked', since })]),
    dev: false,
    ownerLogin: 'me@example.com',
    magicDns: 'box.tail.ts.net',
  });
  try {
    const bearer = { Authorization: `Bearer ${ctx.token}` };
    const login = { 'Tailscale-User-Login': 'me@example.com' };

    assert.equal((await request(ctx.port)).status, 403);
    assert.equal((await request(ctx.port, { headers: { ...bearer, 'Tailscale-User-Login': 'other@example.com' } })).status, 403);
    assert.equal((await request(ctx.port, { headers: login })).status, 401);
    assert.equal((await request(ctx.port, { headers: { ...login, Authorization: 'Bearer wrong' } })).status, 401);

    const response = await request(ctx.port, { headers: { ...login, ...bearer } });
    assert.equal(response.status, 200);
    assert.deepEqual(response.body.environment, ctx.store.getEnvironment());
    assert.deepEqual(Object.keys(response.body.environment).sort(), ['id', 'name']);
    assert.deepEqual(response.body.alerts, [
      {
        id: `t:a:1000:needs_you:${since}`,
        kind: 'needs_you',
        terminal: 'a',
        callout: null,
        name: 'Agent',
        title: null,
        since,
      },
    ]);

    const badMethod = await request(ctx.port, { method: 'POST', headers: { ...login, ...bearer } });
    assert.equal(badMethod.status, 405);
    assert.equal(badMethod.headers.allow, 'GET');
  } finally {
    await ctx.close();
  }
});

test('push.register validates, stores on the calling device, removes on empty, and never logs tokens', async () => {
  const ctx = await startBridge({ pusher: null, dev: true });
  const other = addDevice(ctx.store, { name: 'other phone' });
  ctx.store.setPushToken(other.device.id, 'tok-other');
  const client = await connect(ctx.port, ctx.token);
  try {
    await assert.rejects(client.request('push.register', {}), (err) => err.code === 'invalid');
    await assert.rejects(client.request('push.register', { token: 12 }), (err) => err.code === 'invalid');
    await assert.rejects(client.request('push.register', { token: 'x'.repeat(4097) }), (err) => err.code === 'invalid');
    assert.equal('pushToken' in ctx.store.listDevices().find((d) => d.id === ctx.device.id), false);

    assert.deepEqual(await client.request('push.register', { token: 'tok-a' }), {});
    let devices = ctx.store.listDevices();
    assert.equal(devices.find((d) => d.id === ctx.device.id).pushToken, 'tok-a');
    assert.equal(devices.find((d) => d.id === other.device.id).pushToken, 'tok-other');

    assert.deepEqual(await client.request('push.register', { token: 'tok-b' }), {});
    devices = ctx.store.listDevices();
    assert.equal(devices.find((d) => d.id === ctx.device.id).pushToken, 'tok-b');

    const longest = 'y'.repeat(4096);
    assert.deepEqual(await client.request('push.register', { token: longest }), {});
    assert.equal(ctx.store.listDevices().find((d) => d.id === ctx.device.id).pushToken, longest);

    assert.deepEqual(await client.request('push.register', { token: '' }), {});
    assert.equal('pushToken' in ctx.store.listDevices().find((d) => d.id === ctx.device.id), false);

    assert.deepEqual(await client.request('push.register', { token: 'tok-c' }), {});
    assert.ok(ctx.store.removeDevice(ctx.device.id));
    devices = ctx.store.listDevices();
    assert.equal(devices.some((d) => d.id === ctx.device.id), false);
    assert.equal(devices.find((d) => d.id === other.device.id).pushToken, 'tok-other');

    const logs = ctx.logs.join('\n');
    assert.ok(!logs.includes('tok-a'));
    assert.ok(!logs.includes('tok-b'));
    assert.ok(!logs.includes(longest));
    assert.ok(!logs.includes('tok-c'));
  } finally {
    await client.close();
    await ctx.close();
  }
});

test('hello lists alerts always and push only when a key is loaded', async () => {
  const without = await startBridge({ pusher: null, dev: true });
  try {
    const client = await connect(without.port, without.token);
    try {
      const hello = await client.request('hello', { app: 'test' });
      assert.ok(hello.features.includes('alerts'));
      assert.ok(!hello.features.includes('push'));
    } finally {
      await client.close();
    }
  } finally {
    await without.close();
  }

  const withKey = await startBridge({ pusher: makePusher(), dev: true });
  try {
    const client = await connect(withKey.port, withKey.token);
    try {
      const hello = await client.request('hello', { app: 'test' });
      assert.ok(hello.features.includes('alerts'));
      assert.ok(hello.features.includes('push'));
    } finally {
      await client.close();
    }
  } finally {
    await withKey.close();
  }
});

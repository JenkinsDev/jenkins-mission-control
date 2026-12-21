import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { WebSocket } from 'ws';
import { openStore } from '../src/server/store.mjs';
import { addDevice } from '../src/server/auth.mjs';
import { createBridgeServer } from '../src/server/server.mjs';
import { createSockets } from '../src/server/socket.mjs';

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'mc-bridge-socket-'));
}

function makeFakes() {
  const stateListeners = new Set();
  const terminalListeners = new Set();
  const calls = [];
  let state = {
    spaces: [{ id: 's1', name: 'Work', folder: '/w', color: '#123', tabs: [] }],
    terminals: [],
    starters: [],
  };
  let nextStream = 1;
  const hc = {
    calls,
    state,
    onState(fn) {
      stateListeners.add(fn);
      fn(state);
      return () => stateListeners.delete(fn);
    },
    onTerminal(fn) {
      terminalListeners.add(fn);
      return () => terminalListeners.delete(fn);
    },
    emitState(next) {
      state = next;
      for (const fn of [...stateListeners]) fn(next);
    },
    emitTerminal(event) {
      for (const fn of [...terminalListeners]) fn(event);
    },
    agent: {
      send: async (params) => {
        calls.push(['agent.send', params]);
        return { status: 'ok', started: true };
      },
      keys: async (params) => {
        calls.push(['agent.keys', params]);
        return {};
      },
      interrupt: async (params) => {
        calls.push(['agent.interrupt', params]);
        return { outcome: 'interrupted' };
      },
      upload: async (params) => {
        calls.push(['agent.upload', params]);
        return { path: '/tmp/u' };
      },
      close: async (params) => {
        calls.push(['agent.close', params]);
        return {};
      },
      start: async (params) => {
        calls.push(['agent.start', params]);
        return { terminal: 't9' };
      },
    },
    terminal: {
      open: async (params) => {
        calls.push(['terminal.open', params]);
        const stream = nextStream;
        nextStream += 1;
        return { stream, cols: params.cols, rows: params.rows };
      },
      input: async (params) => {
        calls.push(['terminal.input', params]);
        return {};
      },
      resize: async (params) => {
        calls.push(['terminal.resize', params]);
        return {};
      },
      close: async (params) => {
        calls.push(['terminal.close', params]);
        return {};
      },
    },
    space: {
      rename: async (params) => {
        calls.push(['space.rename', params]);
        return {};
      },
    },
    tab: {
      rename: async (params) => {
        calls.push(['tab.rename', params]);
        return {};
      },
    },
    folders: {
      search: async (params) => {
        calls.push(['folders.search', params]);
        return { folders: [{ path: '/a', name: 'a', git: true }] };
      },
    },
    close() {},
  };
  const chatListeners = new Set();
  const chat = {
    calls,
    open: async (params) => {
      calls.push(['chat.open', params]);
      return {
        chat: `chat-${params.terminal}`,
        items: [{ id: 'i1', kind: 'user', at: 1, text: 'hi' }],
        more: true,
        source: 'claude',
      };
    },
    older: async (params) => {
      calls.push(['chat.older', params]);
      return { items: [], more: false };
    },
    item: async (params) => {
      calls.push(['chat.item', params]);
      return { id: params.id, text: 'full' };
    },
    close: async (params) => {
      calls.push(['chat.close', params]);
      return {};
    },
    onItems(fn) {
      chatListeners.add(fn);
      return () => chatListeners.delete(fn);
    },
    emitItems(event) {
      for (const fn of [...chatListeners]) fn(event);
    },
  };
  return { hc, chat };
}

async function start(options = {}) {
  const dir = tempDir();
  const store = openStore({ dir });
  const { hc, chat } = options.fakes ?? makeFakes();
  const logs = [];
  const bridge = createBridgeServer({
    store,
    hc,
    chat,
    kanban: {
      start(handlers) {
        this.handlers = handlers;
      },
      stop: async () => {},
      isAvailable: () => false,
      request: async () => ({ status: 200, body: {} }),
    },
    usage: { get: () => null, stop() {} },
    pusher: null,
    dev: true,
    version: '0.1.0',
    log: (line) => logs.push(line),
    ...options,
  });
  await new Promise((resolve) => bridge.server.listen(0, '127.0.0.1', resolve));
  const port = bridge.server.address().port;
  const { token } = addDevice(store, { name: 'test' });
  return {
    dir,
    store,
    hc,
    chat,
    logs,
    port,
    token,
    bridge,
    async close() {
      await bridge.shutdown();
      await new Promise((resolve) => bridge.server.close(resolve));
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

async function connect(ctx, headers = {}) {
  const ws = new WebSocket(`ws://localhost:${ctx.port}/ws`, {
    headers: {
      Host: `localhost:${ctx.port}`,
      Authorization: `Bearer ${ctx.token}`,
      ...headers,
    },
  });
  await new Promise((resolve, reject) => {
    ws.once('open', resolve);
    ws.once('error', reject);
  });
  const pending = new Map();
  const events = [];
  const binaries = [];
  const frames = [];
  const allWaiters = [];
  ws.on('close', () => {
    for (const entry of pending.values()) entry.reject(new Error('socket closed'));
    pending.clear();
  });
  ws.on('message', (data, isBinary) => {
    if (isBinary) {
      const buffer = Buffer.from(data);
      binaries.push(buffer);
      frames.push({ kind: 'binary', buffer });
    } else {
      const message = JSON.parse(Buffer.from(data).toString('utf8'));
      frames.push({ kind: 'text', message });
      if (message.id !== undefined && pending.has(message.id)) {
        const entry = pending.get(message.id);
        pending.delete(message.id);
        if (message.error) entry.reject(Object.assign(new Error(message.error.message), { code: message.error.code }));
        else entry.resolve(message.result);
      } else if (message.event !== undefined) {
        events.push(message);
      } else if (message.id !== undefined || message.error !== undefined) {
        events.push(message);
      }
    }
    for (const fn of [...allWaiters]) fn();
  });
  let nextId = 1;
  return {
    ws,
    events,
    binaries,
    frames,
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
    sendRaw(text) {
      ws.send(text);
    },
    async waitFor(predicate, timeoutMs = 2000) {
      const started = Date.now();
      while (!predicate({ events, binaries })) {
        if (Date.now() - started > timeoutMs) {
          throw new Error('timed out waiting for condition');
        }
        await new Promise((resolve) => {
          const timer = setTimeout(resolve, 20);
          const fn = () => {
            clearTimeout(timer);
            allWaiters.splice(allWaiters.indexOf(fn), 1);
            resolve();
          };
          allWaiters.push(fn);
        });
      }
    },
    close() {
      if (ws.readyState === ws.CLOSED) return Promise.resolve();
      const closed = new Promise((resolve) => ws.once('close', resolve));
      ws.close();
      return closed;
    },
  };
}

test('socket methods forward, refuse unknown methods, and stream terminals as binary frames', async () => {
  const ctx = await start();
  const client = await connect(ctx);
  try {
    const hello = await client.request('hello', { app: 'test' });
    assert.equal(hello.environment.id, ctx.store.getEnvironment().id);
    assert.equal(hello.environment.platform, process.platform);
    assert.equal(hello.environment.version, '0.1.0');
    assert.ok(Array.isArray(hello.features));
    assert.ok(hello.features.includes('chat'));
    assert.ok(hello.features.includes('space.create'));

    await assert.rejects(client.request('not.a.method', {}), (err) => err.code === 'unsupported');

    client.sendRaw('{');
    await client.waitFor(({ events }) => events.some((event) => event.code === 'invalid' || event.error?.code === 'invalid'));
    await assert.rejects(client.request('hello', []), (err) => err.code === 'invalid');
    client.sendRaw(JSON.stringify({ method: 'hello' }));
    await client.waitFor(({ events }) => events.some((event) => event.id === null && event.error?.code === 'invalid'));

    const sent = await client.request('agent.send', {
      terminal: 't1',
      text: 'SECRET MESSAGE TEXT',
      clientId: 'c1',
    });
    assert.deepEqual(sent, { status: 'ok', started: true });
    assert.deepEqual(
      ctx.hc.calls.find(([name]) => name === 'agent.send')[1],
      { terminal: 't1', text: 'SECRET MESSAGE TEXT', clientId: 'c1' },
    );
    assert.equal(await client.request('agent.keys', { terminal: 't1', keys: ['enter'] }).then(() => 'ok'), 'ok');
    assert.deepEqual(await client.request('agent.interrupt', { terminal: 't1' }), { outcome: 'interrupted' });
    assert.deepEqual(await client.request('agent.start', { folder: '/a', command: ['fish'] }), { terminal: 't9' });
    assert.deepEqual(await client.request('agent.close', { terminal: 't1' }), {});

    const bigData = 'A'.repeat(11_184_816);
    await assert.rejects(
      client.request('agent.upload', { terminal: 't1', name: 'a.bin', data: bigData }),
      (err) => err.code === 'invalid',
    );
    assert.ok(!ctx.hc.calls.some(([name]) => name === 'agent.upload'));
    assert.deepEqual(
      await client.request('agent.upload', { terminal: 't1', name: 'a.txt', data: Buffer.from('x').toString('base64') }),
      { path: '/tmp/u' },
    );

    assert.deepEqual(await client.request('space.rename', { id: 's1', name: 'S' }), {});
    assert.deepEqual(await client.request('tab.rename', { id: 't1', name: 'T' }), {});
    assert.deepEqual(await client.request('folders.search', { query: 'a' }), {
      folders: [{ path: '/a', name: 'a', git: true }],
    });

    const opened = await client.request('terminal.open', {
      terminal: 't1',
      cols: 80,
      rows: 24,
      mode: 'watch',
    });
    assert.equal(opened.stream, 1);
    assert.equal(opened.cols, 80);
    assert.equal(opened.rows, 24);
    await assert.rejects(
      client.request('terminal.open', { terminal: 't1', cols: 80, rows: 24, mode: 'bad' }),
      (err) => err.code === 'invalid',
    );
    assert.deepEqual(await client.request('terminal.input', { stream: 1, data: 'YQ==' }), {});
    assert.deepEqual(await client.request('terminal.resize', { stream: 1, cols: 100, rows: 30 }), {});

    ctx.hc.emitTerminal({ stream: 1, kind: 'data', data: Buffer.from('hello') });
    await client.waitFor(({ binaries }) => binaries.length >= 1);
    assert.equal(client.binaries[0].readUInt32LE(0), 1);
    assert.equal(client.binaries[0].subarray(4).toString(), 'hello');

    ctx.hc.emitTerminal({ stream: 1, kind: 'size', cols: 100, rows: 30 });
    await client.waitFor(({ events }) =>
      events.some((event) => event.event === 'terminal.size' && event.data.cols === 100),
    );
    assert.deepEqual(await client.request('terminal.close', { stream: 1 }), {});
    await assert.rejects(
      client.request('terminal.input', { stream: 1, data: 'YQ==' }),
      (err) => err.code === 'not_found',
    );

    const openedAgain = await client.request('terminal.open', {
      terminal: 't1',
      cols: 80,
      rows: 24,
      mode: 'watch',
    });
    assert.equal(openedAgain.stream, 2);
    ctx.hc.emitTerminal({ stream: 2, kind: 'closed', reason: 'exited' });
    await client.waitFor(({ events }) =>
      events.some((event) => event.event === 'terminal.closed' && event.data.reason === 'exited'),
    );

    const chat = await client.request('chat.open', { terminal: 't1' });
    assert.deepEqual(chat, {
      chat: 'chat-t1',
      items: [{ id: 'i1', kind: 'user', at: 1, text: 'hi' }],
      more: true,
      source: 'claude',
    });
    ctx.chat.emitItems({ chat: 'chat-t1', items: [{ id: 'i2', text: 'new' }] });
    await client.waitFor(({ events }) =>
      events.some((event) => event.event === 'chat' && event.data.chat === 'chat-t1'),
    );
    assert.deepEqual(await client.request('chat.older', { chat: 'chat-t1', before: 'i1' }), {
      items: [],
      more: false,
    });
    assert.deepEqual(await client.request('chat.item', { chat: 'chat-t1', id: 'i1' }), {
      id: 'i1',
      text: 'full',
    });
    assert.deepEqual(await client.request('chat.close', { chat: 'chat-t1' }), {});
    const before = client.events.length;
    ctx.chat.emitItems({ chat: 'chat-t1', items: [{ id: 'i3' }] });
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.equal(client.events.length, before);

    assert.ok(!ctx.logs.join('\n').includes('SECRET MESSAGE TEXT'));
    assert.ok(!ctx.logs.join('\n').includes(ctx.token));
    assert.ok(!ctx.logs.some((line) => line.includes('terminal.input ok')));
    assert.ok(!ctx.logs.some((line) => line.includes('terminal.resize ok')));
  } finally {
    await client.close();
    await ctx.close();
  }
});

test('socket close closes its streams and chats', async () => {
  const ctx = await start();
  const client = await connect(ctx);
  await client.request('terminal.open', { terminal: 't1', cols: 80, rows: 24, mode: 'control' });
  await client.request('chat.open', { terminal: 't1' });
  await client.close();
  const started = Date.now();
  while (
    !ctx.hc.calls.some(([name, params]) => name === 'terminal.close' && params.stream === 1) ||
    !ctx.chat.calls.some(([name, params]) => name === 'chat.close' && params.chat === 'chat-t1')
  ) {
    if (Date.now() - started > 2000) throw new Error('streams or chats were not closed');
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  await ctx.close();
});

test('state subscribe sends the state and throttles updates to 150 ms', async () => {
  const ctx = await start();
  const client = await connect(ctx);
  try {
    const state = await client.request('state.subscribe');
    assert.equal(state.environment.id, ctx.store.getEnvironment().id);
    assert.equal(state.spaces.length, 1);
    assert.equal(state.kanban.available, false);
    assert.equal(typeof state.at, 'number');

    for (let i = 1; i <= 10; i += 1) {
      ctx.hc.emitState({
        spaces: [],
        terminals: [{ address: `t${i}` }],
        starters: [],
      });
    }
    await new Promise((resolve) => setTimeout(resolve, 260));
    const states = client.events.filter((event) => event.event === 'state');
    assert.ok(states.length >= 1 && states.length <= 2, `got ${states.length} states`);
    assert.equal(states[states.length - 1].data.terminals[0].address, 't10');

    await new Promise((resolve) => setTimeout(resolve, 170));
    const before = states.length;
    ctx.hc.emitState({ spaces: [], terminals: [{ address: 'late' }], starters: [] });
    await new Promise((resolve) => setTimeout(resolve, 260));
    const after = client.events.filter((event) => event.event === 'state');
    assert.ok(after.length >= before + 1);
    assert.equal(after[after.length - 1].data.terminals[0].address, 'late');
  } finally {
    await client.close();
    await ctx.close();
  }
});

test('server sends a ping after 20 s idle (shortened for the test)', async () => {
  const ctx = await start({ pingIntervalMs: 70 });
  const client = await connect(ctx);
  try {
    await new Promise((resolve) => setTimeout(resolve, 220));
    assert.ok(client.events.some((event) => event.event === 'ping'));
    const pings = client.events.filter((event) => event.event === 'ping');
    assert.ok(pings.length >= 2);
    assert.equal(Object.hasOwn(pings[0], 'data'), false);
  } finally {
    await client.close();
    await ctx.close();
  }
});

async function waitUntil(fn, timeoutMs = 2000) {
  const started = Date.now();
  while (!fn()) {
    if (Date.now() - started > timeoutMs) throw new Error('timed out waiting');
    await new Promise((resolve) => setTimeout(resolve, 15));
  }
}

test('first terminal output follows the terminal.open answer', async () => {
  const fakes = makeFakes();
  fakes.hc.terminal.open = async (params) => {
    fakes.hc.calls.push(['terminal.open', params]);
    fakes.hc.emitTerminal({ stream: 42, kind: 'data', data: Buffer.from('first') });
    fakes.hc.emitTerminal({ stream: 42, kind: 'size', cols: 90, rows: 30 });
    return { stream: 42, cols: params.cols, rows: params.rows };
  };
  const ctx = await start({ fakes });
  const client = await connect(ctx);
  try {
    const opened = await client.request('terminal.open', {
      terminal: 't1',
      cols: 80,
      rows: 24,
      mode: 'watch',
    });
    assert.equal(opened.stream, 42);
    await client.waitFor(
      ({ events, binaries }) =>
        binaries.length >= 1 && events.some((event) => event.event === 'terminal.size'),
    );
    const answerIndex = client.frames.findIndex(
      (frame) => frame.kind === 'text' && frame.message.id === 1 && frame.message.result?.stream === 42,
    );
    const binaryIndex = client.frames.findIndex((frame) => frame.kind === 'binary');
    const sizeIndex = client.frames.findIndex(
      (frame) => frame.kind === 'text' && frame.message.event === 'terminal.size',
    );
    assert.ok(answerIndex >= 0);
    assert.ok(binaryIndex > answerIndex, 'first bytes come after the answer');
    assert.ok(sizeIndex > answerIndex);
    assert.equal(client.frames[binaryIndex].buffer.readUInt32LE(0), 42);
    assert.equal(client.frames[binaryIndex].buffer.subarray(4).toString(), 'first');
    assert.equal(client.events.find((event) => event.event === 'terminal.size').data.cols, 90);
  } finally {
    await client.close();
    await ctx.close();
  }
});

test('closing a socket while terminal.open is pending closes the new stream', async () => {
  const fakes = makeFakes();
  let release;
  let opened;
  const openCalled = new Promise((resolve) => {
    opened = resolve;
  });
  fakes.hc.terminal.open = (params) => {
    fakes.hc.calls.push(['terminal.open', params]);
    opened();
    return new Promise((resolve) => {
      release = resolve;
    });
  };
  const ctx = await start({ fakes });
  const client = await connect(ctx);
  const request = client.request('terminal.open', {
    terminal: 't1',
    cols: 80,
    rows: 24,
    mode: 'control',
  }).catch(() => {});
  await openCalled;
  await client.close();
  await new Promise((resolve) => setTimeout(resolve, 50));
  release({ stream: 9, cols: 80, rows: 24 });
  await waitUntil(() =>
    ctx.hc.calls.some(([name, params]) => name === 'terminal.close' && params.stream === 9),
  );
  await request;
  assert.equal(
    ctx.hc.calls.filter(([name, params]) => name === 'terminal.close' && params.stream === 9).length,
    1,
  );
  await ctx.close();
});

test('closing a socket while chat.open is pending closes the new chat once', async () => {
  const fakes = makeFakes();
  let release;
  let opened;
  const openCalled = new Promise((resolve) => {
    opened = resolve;
  });
  fakes.chat.open = (params) => {
    fakes.chat.calls.push(['chat.open', params]);
    opened();
    return new Promise((resolve) => {
      release = resolve;
    });
  };
  const ctx = await start({ fakes });
  const client = await connect(ctx);
  const request = client.request('chat.open', { terminal: 't1' }).catch(() => {});
  await openCalled;
  await client.close();
  await new Promise((resolve) => setTimeout(resolve, 50));
  release({ chat: 'chat-pending', items: [], more: false, source: 'claude' });
  await waitUntil(() =>
    ctx.chat.calls.some(([name, params]) => name === 'chat.close' && params.chat === 'chat-pending'),
  );
  await request;
  assert.equal(
    ctx.chat.calls.filter(([name, params]) => name === 'chat.close' && params.chat === 'chat-pending')
      .length,
    1,
  );
  await ctx.close();
});

test('chat close counts per socket and does not remove other sockets', async () => {
  const fakes = makeFakes();
  fakes.chat.open = async (params) => {
    fakes.chat.calls.push(['chat.open', params]);
    return { chat: 'shared', items: [], more: false, source: 'claude' };
  };
  const ctx = await start({ fakes });
  const a = await connect(ctx);
  const b = await connect(ctx);
  try {
    await a.request('chat.open', { terminal: 't1' });
    await a.request('chat.open', { terminal: 't1' });
    await waitUntil(
      () =>
        ctx.chat.calls.filter(([name]) => name === 'chat.close').length === 1,
    );

    await b.request('chat.open', { terminal: 't1' });
    fakes.chat.emitItems({ chat: 'shared', items: [{ id: 'i2' }] });
    await a.waitFor(({ events }) =>
      events.some((event) => event.event === 'chat' && event.data.items[0].id === 'i2'),
    );
    await b.waitFor(({ events }) =>
      events.some((event) => event.event === 'chat' && event.data.items[0].id === 'i2'),
    );

    assert.deepEqual(await a.request('chat.close', { chat: 'shared' }), {});
    await waitUntil(
      () => ctx.chat.calls.filter(([name]) => name === 'chat.close').length === 2,
    );
    const aBefore = a.events.length;
    fakes.chat.emitItems({ chat: 'shared', items: [{ id: 'i3' }] });
    await b.waitFor(({ events }) =>
      events.some((event) => event.event === 'chat' && event.data.items[0].id === 'i3'),
    );
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.equal(a.events.length, aBefore);

    await b.close();
    await waitUntil(
      () => ctx.chat.calls.filter(([name]) => name === 'chat.close').length === 3,
    );
  } finally {
    await a.close();
    await b.close();
    await ctx.close();
  }
});

test('terminal input, resize and close refuse a stream the socket does not own', async () => {
  const ctx = await start();
  const a = await connect(ctx);
  const b = await connect(ctx);
  try {
    const opened = await a.request('terminal.open', {
      terminal: 't1',
      cols: 80,
      rows: 24,
      mode: 'control',
    });
    assert.equal(opened.stream, 1);
    await assert.rejects(
      b.request('terminal.input', { stream: 1, data: 'YQ==' }),
      (err) => err.code === 'not_found',
    );
    await assert.rejects(
      b.request('terminal.resize', { stream: 1, cols: 90, rows: 30 }),
      (err) => err.code === 'not_found',
    );
    await assert.rejects(
      b.request('terminal.close', { stream: 1 }),
      (err) => err.code === 'not_found',
    );
    assert.ok(
      !ctx.hc.calls.some(
        ([name]) => name === 'terminal.input' || name === 'terminal.resize' || name === 'terminal.close',
      ),
    );
    assert.deepEqual(await a.request('terminal.input', { stream: 1, data: 'YQ==' }), {});
    assert.deepEqual(await a.request('terminal.resize', { stream: 1, cols: 90, rows: 30 }), {});
    assert.ok(!ctx.logs.some((line) => line.includes('terminal.input ok')));
    assert.ok(!ctx.logs.some((line) => line.includes('terminal.resize ok')));
    assert.deepEqual(await a.request('terminal.close', { stream: 1 }), {});
    await assert.rejects(
      a.request('terminal.resize', { stream: 1, cols: 90, rows: 30 }),
      (err) => err.code === 'not_found',
    );
  } finally {
    await a.close();
    await b.close();
    await ctx.close();
  }
});

class HeartbeatSocket extends EventEmitter {
  constructor() {
    super();
    this.OPEN = 1;
    this.readyState = 1;
    this.bufferedAmount = 0;
    this.pings = 0;
    this.terminated = false;
  }
  send(data, opts, cb) {
    if (typeof opts === 'function') cb = opts;
    if (cb) cb();
  }
  ping() {
    this.pings += 1;
  }
  close(code) {
    this.closeCode = code;
    this.readyState = 3;
    this.emit('close');
  }
  terminate() {
    this.terminated = true;
    this.readyState = 3;
    this.emit('close');
  }
}

test('ws ping heartbeat terminates a peer that never pongs', async () => {
  const hc = {
    onTerminal: () => () => {},
    terminal: { close: async () => ({}) },
  };
  const sockets = createSockets({
    hc,
    chat: null,
    kanban: null,
    usage: null,
    environment: { id: 'e', name: 'n', platform: 'test', version: '1' },
    buildState: () => ({}),
    pingIntervalMs: 100000,
    wsPingIntervalMs: 40,
    wsPongTimeoutMs: 150,
  });
  const ws = new HeartbeatSocket();
  sockets.attach(ws);
  await new Promise((resolve) => setTimeout(resolve, 70));
  assert.ok(ws.pings >= 1);
  assert.equal(ws.terminated, false, 'a pong was not needed yet');
  ws.emit('pong');
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.equal(ws.terminated, false, 'pong reset the 25 s deadline');
  await waitUntil(() => ws.terminated, 400);
  assert.ok(ws.pings >= 2);
  await sockets.closeAll();
});

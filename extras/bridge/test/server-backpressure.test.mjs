import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createOutputGate } from '../src/server/output-gate.mjs';
import { createSockets } from '../src/server/socket.mjs';

test('output gate pauses above the limit, never drops, and resumes below half', () => {
  let buffered = 0;
  let paused = 0;
  let resumed = 0;
  const sent = [];
  const gate = createOutputGate({
    limit: 100,
    getBuffered: () => buffered,
    send(chunk) {
      sent.push(chunk);
      buffered += chunk.length;
    },
    pause() {
      paused += 1;
    },
    resume() {
      resumed += 1;
    },
  });
  assert.equal(gate.push(Buffer.alloc(60)), true);
  assert.equal(paused, 0);
  assert.equal(gate.push(Buffer.alloc(60)), true);
  assert.equal(paused, 1);
  assert.equal(gate.isPaused(), true);
  assert.equal(gate.push(Buffer.alloc(10)), true, 'chunks still arriving are sent');
  assert.equal(sent.length, 3);
  assert.equal(paused, 1);

  buffered = 50;
  gate.onDrain();
  assert.equal(resumed, 0, 'at half the limit it stays paused');
  buffered = 49;
  gate.onDrain();
  assert.equal(resumed, 1);
  assert.equal(gate.isPaused(), false);
  assert.equal(gate.push(Buffer.alloc(10)), true);
  assert.equal(sent.length, 4);

  const highPaused = [];
  const high = createOutputGate({
    limit: 100,
    getBuffered: () => 200,
    send(chunk) {
      highPaused.push(chunk);
    },
    pause() {
      paused += 1;
    },
    resume() {},
  });
  assert.equal(high.push(Buffer.alloc(1)), true);
  assert.equal(highPaused.length, 1, 'a chunk already read is never dropped');
  assert.equal(paused, 2);
});

class FakeSocket extends EventEmitter {
  constructor() {
    super();
    this.OPEN = 1;
    this.readyState = 1;
    this.bufferedAmount = 0;
    this.sent = [];
    this.callbacks = [];
    this.pings = 0;
    this.terminated = false;
  }
  send(data, opts, cb) {
    if (typeof opts === 'function') {
      cb = opts;
      opts = {};
    }
    if (opts?.binary) {
      const frame = Buffer.isBuffer(data) ? data : Buffer.from(data);
      this.sent.push({ kind: 'binary', frame });
      this.bufferedAmount += frame.length;
      if (cb) this.callbacks.push(cb);
    } else {
      this.sent.push({ kind: 'text', message: JSON.parse(data) });
      if (cb) cb();
    }
  }
  ping() {
    this.pings += 1;
  }
  terminate() {
    this.terminated = true;
    this.readyState = 3;
    this.emit('close');
  }
  close() {
    if (this.readyState === 3) return;
    this.readyState = 3;
    this.emit('close');
  }
}

async function waitFor(fn, timeoutMs = 1000) {
  const started = Date.now();
  while (!fn()) {
    if (Date.now() - started > timeoutMs) throw new Error('timed out');
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

test('a slow socket pauses the terminal stream above 4 MB buffered and resumes below half', async () => {
  let terminalListener = null;
  const pauses = [];
  const resumes = [];
  const closes = [];
  const hc = {
    onTerminal(fn) {
      terminalListener = fn;
      return () => {};
    },
    terminal: {
      pause(stream) {
        pauses.push(stream);
      },
      resume(stream) {
        resumes.push(stream);
      },
      open: async () => ({ stream: 7, cols: 80, rows: 24 }),
      close: async (params) => {
        closes.push(params);
        return {};
      },
    },
  };
  const sockets = createSockets({
    hc,
    chat: null,
    kanban: null,
    usage: null,
    environment: { id: 'e', name: 'n', platform: 'test', version: '1' },
    buildState: () => ({}),
    pingIntervalMs: 100000,
  });
  const ws = new FakeSocket();
  sockets.attach(ws);
  ws.emit(
    'message',
    Buffer.from(
      JSON.stringify({
        id: 1,
        method: 'terminal.open',
        params: { terminal: 't', cols: 80, rows: 24, mode: 'watch' },
      }),
    ),
    false,
  );
  await waitFor(() => ws.sent.some((entry) => entry.kind === 'text' && entry.message.id === 1));
  assert.equal(pauses.length, 0);
  assert.equal(resumes.length, 0);

  const megabyte = Buffer.alloc(1024 * 1024, 65);
  for (let i = 0; i < 4; i += 1) {
    terminalListener({ stream: 7, kind: 'data', data: megabyte });
  }
  const binaryAfterLimit = ws.sent.filter((entry) => entry.kind === 'binary');
  assert.equal(binaryAfterLimit.length, 4);
  assert.equal(binaryAfterLimit[0].frame.readUInt32LE(0), 7);
  assert.ok(ws.bufferedAmount > 4 * 1024 * 1024);
  assert.deepEqual(pauses, [7]);

  terminalListener({ stream: 7, kind: 'data', data: Buffer.from('still sent while paused') });
  const binariesPaused = ws.sent.filter((entry) => entry.kind === 'binary');
  assert.equal(binariesPaused.length, 5, 'output is never dropped');
  assert.equal(binariesPaused[4].frame.subarray(4).toString(), 'still sent while paused');
  assert.equal(pauses.length, 1);

  ws.bufferedAmount = Math.floor(2.5 * 1024 * 1024);
  ws.emit('drain');
  assert.deepEqual(resumes, [], 'still paused above half the limit');
  ws.bufferedAmount = 1024 * 1024;
  ws.emit('drain');
  assert.deepEqual(resumes, [7]);

  terminalListener({ stream: 7, kind: 'data', data: Buffer.from('after drain') });
  const binaries = ws.sent.filter((entry) => entry.kind === 'binary');
  assert.equal(binaries.length, 6);
  assert.equal(binaries[5].frame.subarray(4).toString(), 'after drain');

  ws.close();
  await sockets.closeAll();
  assert.deepEqual(closes, [{ stream: 7 }]);
});

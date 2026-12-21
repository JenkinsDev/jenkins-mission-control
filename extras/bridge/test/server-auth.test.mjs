import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { WebSocket } from 'ws';
import { defaultEnvironmentName, openStore } from '../src/server/store.mjs';
import { createBridgeServer } from '../src/server/server.mjs';
import {
  addDevice,
  consumePairing,
  createPairing,
  hashToken,
  matchToken,
  PAIRING_MAX_TRIES,
} from '../src/server/auth.mjs';

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'mc-bridge-auth-'));
}

function request(port, { method = 'GET', path: pathname = '/', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const finalHeaders = { Host: `localhost:${port}`, ...headers };
    if (body !== undefined) {
      if (finalHeaders['content-length'] === undefined) {
        finalHeaders['content-length'] = String(Buffer.byteLength(body));
      }
    }
    const req = http.request(
      { hostname: '127.0.0.1', port, method, path: pathname, headers: finalHeaders },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          const raw = Buffer.concat(chunks).toString('utf8');
          let parsed = null;
          if (raw.trim()) {
            try {
              parsed = JSON.parse(raw);
            } catch {
              parsed = raw;
            }
          }
          resolve({ status: res.statusCode, headers: res.headers, body: parsed });
        });
      },
    );
    req.on('error', reject);
    if (body !== undefined) req.write(body);
    req.end();
  });
}

function fakeHc() {
  const stateListeners = new Set();
  const terminalListeners = new Set();
  const calls = [];
  let state = { spaces: [], terminals: [], starters: [] };
  return {
    calls,
    onState(fn) {
      stateListeners.add(fn);
      fn(state);
      return () => stateListeners.delete(fn);
    },
    onTerminal(fn) {
      terminalListeners.add(fn);
      return () => terminalListeners.delete(fn);
    },
    agent: {
      send: async () => ({ status: 'ok', started: false }),
      keys: async () => ({}),
      interrupt: async () => ({ outcome: 'interrupted' }),
      upload: async () => ({ path: '/tmp/upload' }),
      close: async () => ({}),
      start: async () => ({ terminal: 't1' }),
    },
    terminal: {
      open: async () => ({ stream: 1, cols: 80, rows: 24 }),
      input: async () => ({}),
      resize: async () => ({}),
      close: async (params) => {
        calls.push(['terminal.close', params]);
        return {};
      },
    },
    space: { rename: async () => ({}) },
    tab: { rename: async () => ({}) },
    folders: { search: async () => ({ folders: [] }) },
    close() {},
  };
}

async function start(options = {}) {
  const dir = options.dir ?? tempDir();
  const store = openStore({ dir });
  const hc = options.hc ?? fakeHc();
  const logs = [];
  const bridge = createBridgeServer({
    store,
    hc,
    chat: {
      open: async () => ({ chat: 'c1', items: [], more: false, source: 'claude' }),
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
    usage: { get: () => null, stop() {} },
    pusher: null,
    dev: false,
    ownerLogin: 'me@example.com',
    magicDns: 'box.tail.ts.net',
    log: (line) => logs.push(line),
    ...options,
  });
  await new Promise((resolve) => bridge.server.listen(0, '127.0.0.1', resolve));
  const port = bridge.server.address().port;
  return {
    dir,
    store,
    hc,
    logs,
    port,
    bridge,
    async close() {
      await bridge.shutdown();
      await new Promise((resolve) => bridge.server.close(resolve));
      if (!options.dir) fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

test('state folder and files use private permissions and persist the environment', () => {
  const dir = tempDir();
  try {
    const store = openStore({ dir });
    const env = store.getEnvironment();
    assert.match(env.id, /^[0-9a-f-]{36}$/);
    assert.equal(defaultEnvironmentName('box.local'), 'box');
    assert.equal(defaultEnvironmentName('box'), 'box');
    assert.equal(env.name, defaultEnvironmentName());
    assert.equal(fs.statSync(dir).mode & 0o777, 0o700);
    assert.equal(fs.statSync(path.join(dir, 'environment.json')).mode & 0o777, 0o600);
    const again = openStore({ dir });
    assert.deepEqual(again.getEnvironment(), env);
    const device = addDevice(store, { name: 'Pixel' });
    const raw = fs.readFileSync(path.join(dir, 'devices.json'), 'utf8');
    assert.ok(!raw.includes(device.token));
    assert.ok(raw.includes(hashToken(device.token)));
    assert.equal(fs.statSync(path.join(dir, 'devices.json')).mode & 0o777, 0o600);
    assert.ok(store.removeDevice(device.device.id));
    assert.equal(matchToken(store, device.token), null);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('pairing codes expire, are single use, and lock after five tries', () => {
  const dir = tempDir();
  try {
    const store = openStore({ dir });
    const first = createPairing(store, { now: 1000, code: 'ABCDEFGHJK' });
    assert.equal(first.expiresAt, 1000 + 10 * 60 * 1000);
    assert.equal(store.readPairing().codeHash, crypto.createHash('sha256').update('ABCDEFGHJK').digest('hex'));
    assert.equal(store.readPairing().tries, 0);
    assert.equal(consumePairing(store, 'WRONGCODE', { now: 2000 }).ok, false);
    assert.equal(store.readPairing().tries, 1);
    assert.equal(consumePairing(store, 'abcdefghjk', { now: 2000 }).ok, true);
    assert.equal(store.readPairing(), null);
    assert.equal(consumePairing(store, 'ABCDEFGHJK', { now: 2000 }).reason, 'missing');

    createPairing(store, { now: 1000, code: 'EXPIREDCODE', ttlMs: 1000 });
    assert.equal(consumePairing(store, 'EXPIREDCODE', { now: 2001 }).reason, 'expired');
    assert.equal(store.readPairing(), null);

    createPairing(store, { now: 1000, code: 'GUESSME123' });
    for (let i = 1; i < PAIRING_MAX_TRIES; i += 1) {
      assert.equal(consumePairing(store, `NOPE${i}`, { now: 1000 }).ok, false);
      assert.equal(store.readPairing().tries, i);
    }
    assert.equal(consumePairing(store, 'NOPE5', { now: 1000 }).reason, 'locked');
    assert.equal(consumePairing(store, 'GUESSME123', { now: 1000 }).reason, 'locked');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('health is public but still checks Host and Origin', async () => {
  const ctx = await start();
  try {
    const ok = await request(ctx.port, { path: '/health' });
    assert.equal(ok.status, 200);
    assert.deepEqual(ok.body, { name: 'mc-bridge', version: '0.1.0' });

    const numeric = await request(ctx.port, {
      path: '/health',
      headers: { Host: `127.0.0.1:${ctx.port}` },
    });
    assert.equal(numeric.status, 200);

    const badHost = await request(ctx.port, {
      path: '/health',
      headers: { Host: `evil.example:${ctx.port}` },
    });
    assert.equal(badHost.status, 403);
    const wrongPort = await request(ctx.port, {
      path: '/health',
      headers: { Host: 'localhost:1' },
    });
    assert.equal(wrongPort.status, 403);
    const badOrigin = await request(ctx.port, {
      path: '/health',
      headers: { Origin: 'https://evil.example' },
    });
    assert.equal(badOrigin.status, 403);
    const goodOrigin = await request(ctx.port, {
      path: '/health',
      headers: { Origin: `http://localhost:${ctx.port}` },
    });
    assert.equal(goodOrigin.status, 200);
    const magicHost = await request(ctx.port, {
      path: '/health',
      headers: { Host: `box.tail.ts.net:${ctx.port}`, Origin: `https://box.tail.ts.net:${ctx.port}` },
    });
    assert.equal(magicHost.status, 200);
    const wrongMethod = await request(ctx.port, { path: '/health', method: 'POST' });
    assert.equal(wrongMethod.status, 405);
    assert.equal(wrongMethod.headers.allow, 'GET');
  } finally {
    await ctx.close();
  }
});

test('pairing over HTTP checks login, consumes the code and rejects bad attempts', async () => {
  const ctx = await start();
  try {
    const pairing = createPairing(ctx.store, { now: Date.now(), code: 'PAIRCODE12' });
    assert.ok(pairing.code);
    const missingLogin = await request(ctx.port, {
      method: 'POST',
      path: '/pair',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code: 'PAIRCODE12', device: 'Pixel' }),
    });
    assert.equal(missingLogin.status, 403);
    const wrongLogin = await request(ctx.port, {
      method: 'POST',
      path: '/pair',
      headers: {
        'content-type': 'application/json',
        'Tailscale-User-Login': 'other@example.com',
      },
      body: JSON.stringify({ code: 'PAIRCODE12', device: 'Pixel' }),
    });
    assert.equal(wrongLogin.status, 403);

    const wrongCode = await request(ctx.port, {
      method: 'POST',
      path: '/pair',
      headers: {
        'content-type': 'application/json',
        'Tailscale-User-Login': 'me@example.com',
      },
      body: JSON.stringify({ code: 'NOTTHERIGHT', device: 'Pixel' }),
    });
    assert.equal(wrongCode.status, 401);
    assert.equal(ctx.store.readPairing().tries, 1);

    const good = await request(ctx.port, {
      method: 'POST',
      path: '/pair',
      headers: {
        'content-type': 'application/json',
        'Tailscale-User-Login': 'me@example.com',
      },
      body: JSON.stringify({ code: 'PAIRCODE12', device: 'Pixel' }),
    });
    assert.equal(good.status, 200);
    assert.deepEqual(Object.keys(good.body).sort(), ['environment', 'token']);
    assert.equal(good.body.environment.id, ctx.store.getEnvironment().id);
    assert.equal(good.body.environment.name, ctx.store.getEnvironment().name);
    assert.equal(good.body.environment.platform, process.platform);
    assert.equal(good.body.environment.version, '0.1.0');
    assert.ok(!JSON.stringify(ctx.store.listDevices()).includes(good.body.token));

    const reused = await request(ctx.port, {
      method: 'POST',
      path: '/pair',
      headers: {
        'content-type': 'application/json',
        'Tailscale-User-Login': 'me@example.com',
      },
      body: JSON.stringify({ code: 'PAIRCODE12', device: 'Pixel 2' }),
    });
    assert.equal(reused.status, 401);

    createPairing(ctx.store, { now: 1000, code: 'EXPIRED123', ttlMs: 1000 });
    const expired = await request(ctx.port, {
      method: 'POST',
      path: '/pair',
      headers: {
        'content-type': 'application/json',
        'Tailscale-User-Login': 'me@example.com',
      },
      body: JSON.stringify({ code: 'EXPIRED123', device: 'Pixel' }),
    });
    assert.equal(expired.status, 401);

    createPairing(ctx.store, { now: Date.now(), code: 'GUESS12345' });
    for (let i = 0; i < 5; i += 1) {
      const guessed = await request(ctx.port, {
        method: 'POST',
        path: '/pair',
        headers: {
          'content-type': 'application/json',
          'Tailscale-User-Login': 'me@example.com',
        },
        body: JSON.stringify({ code: `BADCODE${i}0`, device: 'Pixel' }),
      });
      assert.equal(guessed.status, 401);
    }
    const locked = await request(ctx.port, {
      method: 'POST',
      path: '/pair',
      headers: {
        'content-type': 'application/json',
        'Tailscale-User-Login': 'me@example.com',
      },
      body: JSON.stringify({ code: 'GUESS12345', device: 'Pixel' }),
    });
    assert.equal(locked.status, 401);

    const getPair = await request(ctx.port, {
      path: '/pair',
      headers: { 'Tailscale-User-Login': 'me@example.com' },
    });
    assert.equal(getPair.status, 405);

    assert.ok(!ctx.logs.join('\n').includes(good.body.token));
    assert.ok(!ctx.logs.join('\n').includes('PAIRCODE12'));
  } finally {
    await ctx.close();
  }
});

test('bearer tokens are required, checked in constant form, and revocable', async () => {
  const ctx = await start();
  try {
    const headers = { 'Tailscale-User-Login': 'me@example.com' };
    const missing = await request(ctx.port, { path: '/nothing', headers });
    assert.equal(missing.status, 401);
    const wrong = await request(ctx.port, {
      path: '/nothing',
      headers: { ...headers, Authorization: 'Bearer nope' },
    });
    assert.equal(wrong.status, 401);

    const { token, device } = addDevice(ctx.store, { name: 'Pixel' });
    const authed = await request(ctx.port, {
      path: '/nothing',
      headers: { ...headers, Authorization: `Bearer ${token}` },
    });
    assert.equal(authed.status, 404);

    const wrongLogin = await request(ctx.port, {
      path: '/nothing',
      headers: { ...headers, 'Tailscale-User-Login': 'evil@example.com', Authorization: `Bearer ${token}` },
    });
    assert.equal(wrongLogin.status, 403);

    ctx.store.removeDevice(device.id);
    const revoked = await request(ctx.port, {
      path: '/nothing',
      headers: { ...headers, Authorization: `Bearer ${token}` },
    });
    assert.equal(revoked.status, 401);

    const badOrigin = await request(ctx.port, {
      path: '/nothing',
      headers: { ...headers, Origin: 'https://evil.example' },
    });
    assert.equal(badOrigin.status, 403);
  } finally {
    await ctx.close();
  }
});

test('bodies over the limit are refused', async () => {
  const ctx = await start();
  try {
    createPairing(ctx.store, { now: Date.now(), code: 'BIGBODY123' });
    const big = JSON.stringify({ code: 'BIGBODY123', device: 'Pixel', pad: 'x'.repeat(80 * 1024) });
    const oversized = await request(ctx.port, {
      method: 'POST',
      path: '/pair',
      headers: {
        'content-type': 'application/json',
        'Tailscale-User-Login': 'me@example.com',
      },
      body: big,
    });
    assert.equal(oversized.status, 413);
    assert.equal(ctx.store.readPairing().tries, 0);

    const chunked = await new Promise((resolve, reject) => {
      const req = http.request(
        {
          hostname: '127.0.0.1',
          port: ctx.port,
          method: 'POST',
          path: '/pair',
          headers: {
            Host: `localhost:${ctx.port}`,
            'content-type': 'application/json',
            'Tailscale-User-Login': 'me@example.com',
            'transfer-encoding': 'chunked',
          },
        },
        (res) => {
          res.resume();
          res.on('end', () => resolve(res.statusCode));
        },
      );
      req.on('error', reject);
      req.write('{"code":"BIGBODY123","device":"Pixel","pad":"');
      req.write('x'.repeat(70 * 1024));
      req.end('"}');
    });
    assert.equal(chunked, 413);
    assert.equal(ctx.store.readPairing().tries, 0);

    const badType = await request(ctx.port, {
      method: 'POST',
      path: '/pair',
      headers: {
        'content-type': 'text/plain',
        'Tailscale-User-Login': 'me@example.com',
      },
      body: '{"code":"BIGBODY123","device":"Pixel"}',
    });
    assert.equal(badType.status, 400);
  } finally {
    await ctx.close();
  }
});

test('websocket upgrade refuses missing, revoked and wrong-login connections', async () => {
  const ctx = await start();
  try {
    const open = (headers) =>
      new Promise((resolve) => {
        const ws = new WebSocket(`ws://localhost:${ctx.port}/ws`, {
          headers: { Host: `localhost:${ctx.port}`, ...headers },
        });
        ws.on('open', () => {
          ws.close();
          resolve(200);
        });
        ws.on('unexpected-response', (_req, res) => {
          res.resume();
          resolve(res.statusCode);
        });
        ws.on('error', () => {});
      });
    assert.equal(await open({ 'Tailscale-User-Login': 'me@example.com' }), 401);
    const { token, device } = addDevice(ctx.store, { name: 'Pixel' });
    assert.equal(
      await open({
        'Tailscale-User-Login': 'me@example.com',
        Authorization: `Bearer ${token}`,
      }),
      200,
    );
    assert.equal(
      await open({
        'Tailscale-User-Login': 'evil@example.com',
        Authorization: `Bearer ${token}`,
      }),
      403,
    );
    assert.equal(
      await open({
        Host: `evil.example:${ctx.port}`,
        'Tailscale-User-Login': 'me@example.com',
        Authorization: `Bearer ${token}`,
      }),
      403,
    );
    assert.equal(
      await open({
        Origin: 'https://evil.example',
        'Tailscale-User-Login': 'me@example.com',
        Authorization: `Bearer ${token}`,
      }),
      403,
    );
    ctx.store.removeDevice(device.id);
    assert.equal(
      await open({
        'Tailscale-User-Login': 'me@example.com',
        Authorization: `Bearer ${token}`,
      }),
      401,
    );
  } finally {
    await ctx.close();
  }
});

test('revoking a device closes its live socket with 4401 and its streams', async () => {
  const ctx = await start();
  const bridgePath = fileURLToPath(new URL('../bridge.mjs', import.meta.url));
  const { token, device } = addDevice(ctx.store, { name: 'Pixel' });
  const { token: otherToken } = addDevice(ctx.store, { name: 'Other' });
  const headers = {
    Host: `localhost:${ctx.port}`,
    'Tailscale-User-Login': 'me@example.com',
  };
  const ws = new WebSocket(`ws://localhost:${ctx.port}/ws`, {
    headers: { ...headers, Authorization: `Bearer ${token}` },
  });
  const other = new WebSocket(`ws://localhost:${ctx.port}/ws`, {
    headers: { ...headers, Authorization: `Bearer ${otherToken}` },
  });
  await Promise.all([
    new Promise((resolve, reject) => {
      ws.once('open', resolve);
      ws.once('error', reject);
    }),
    new Promise((resolve, reject) => {
      other.once('open', resolve);
      other.once('error', reject);
    }),
  ]);
  try {
    const opened = new Promise((resolve) => {
      ws.on('message', (data) => {
        const message = JSON.parse(Buffer.from(data).toString('utf8'));
        if (message.id === 1) resolve(message.result);
      });
    });
    ws.send(
      JSON.stringify({
        id: 1,
        method: 'terminal.open',
        params: { terminal: 't1', cols: 80, rows: 24, mode: 'control' },
      }),
    );
    assert.equal((await opened).stream, 1);

    const closedCode = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('socket did not close')), 2000);
      ws.once('close', (code) => {
        clearTimeout(timer);
        resolve(code);
      });
    });
    const result = spawnSync(process.execPath, [bridgePath, 'revoke', device.id], {
      encoding: 'utf8',
      env: { ...process.env, MC_BRIDGE_STATE: ctx.dir },
    });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(await closedCode, 4401);
    const started = Date.now();
    while (
      !ctx.hc.calls.some(
        ([name, params]) => name === 'terminal.close' && params.stream === 1,
      )
    ) {
      if (Date.now() - started > 2000) throw new Error('stream was not closed on revoke');
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    await new Promise((resolve) => setTimeout(resolve, 180));
    assert.equal(other.readyState, WebSocket.OPEN);
  } finally {
    ws.terminate();
    other.close();
    await new Promise((resolve) => other.once('close', resolve));
    await ctx.close();
  }
});

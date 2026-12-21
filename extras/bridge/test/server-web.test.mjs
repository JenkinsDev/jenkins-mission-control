import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { WebSocket, WebSocketServer } from 'ws';
import { addDevice } from '../src/server/auth.mjs';
import { createBridgeServer } from '../src/server/server.mjs';
import { openStore } from '../src/server/store.mjs';
import { createWeb } from '../src/server/web.mjs';

const EXPIRED_LINK = 'This link has expired. Open it again from the app.';
const SERVE_HINT = 'Run: tailscale serve --bg --https=4319 http://127.0.0.1:4319';

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'mc-bridge-web-'));
}

function request({ port, path = '/', method = 'GET', headers = {}, body = null }) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path, method, headers }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => {
        resolve({
          status: res.statusCode,
          headers: res.headers,
          body: Buffer.concat(chunks).toString('utf8'),
        });
      });
    });
    req.on('error', reject);
    if (body !== null) req.write(body);
    req.end();
  });
}

function closeServer(server) {
  return new Promise((resolve) => {
    try {
      server.close(() => resolve());
      server.closeAllConnections?.();
    } catch {
      resolve();
    }
  });
}

function ticketFrom(url) {
  return new URL(url).searchParams.get('ticket');
}

async function redeem(port, ticket) {
  const res = await request({ port, path: `/__mc/open?ticket=${encodeURIComponent(ticket)}` });
  const setCookie = res.headers['set-cookie']?.[0] ?? '';
  const match = /^mc_web=([^;]+)/.exec(setCookie);
  return { res, setCookie, session: match?.[1] ?? null };
}

async function closedPort() {
  const probe = net.createServer();
  await new Promise((resolve) => probe.listen(0, '127.0.0.1', resolve));
  const port = probe.address().port;
  await new Promise((resolve) => probe.close(resolve));
  return port;
}

async function startWeb(options = {}) {
  const web = createWeb({
    publicHost: 'box.tail.ts.net',
    isServed: async () => true,
    ...options,
  });
  const server = http.createServer(web.handler);
  server.on('upgrade', web.upgrade);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    web,
    server,
    port: server.address().port,
    close: () => closeServer(server),
  };
}

test('web.open makes a single-use ticket that expires after 60 s', async () => {
  let clock = 1_700_000_000_000;
  const ctx = await startWeb({ now: () => clock });
  try {
    const opened = await ctx.web.open({ port: 5000, path: '/page?x=1' }, 'dev1');
    assert.match(opened.url, /^https:\/\/box\.tail\.ts\.net:4319\/__mc\/open\?ticket=/);
    const ticket = ticketFrom(opened.url);
    assert.match(ticket, /^[A-Za-z0-9_-]{43}$/);

    const first = await redeem(ctx.port, ticket);
    assert.equal(first.res.status, 302);
    assert.equal(first.res.headers.location, '/page?x=1');
    assert.match(
      first.setCookie,
      /^mc_web=[A-Za-z0-9_-]{43}; HttpOnly; Secure; SameSite=Lax; Path=\/; Max-Age=43200$/,
    );
    assert.ok(first.session);

    const second = await redeem(ctx.port, ticket);
    assert.equal(second.res.status, 401);
    assert.match(second.res.headers['content-type'], /^text\/plain/);
    assert.equal(second.res.body, EXPIRED_LINK);

    const expired = await ctx.web.open({ port: 5000 }, 'dev1');
    clock += 60_000;
    const late = await redeem(ctx.port, ticketFrom(expired.url));
    assert.equal(late.res.status, 401);
    assert.equal(late.res.body, EXPIRED_LINK);

    const fallback = await ctx.web.open({ port: 5000 }, 'dev1');
    const fallbackRes = await redeem(ctx.port, ticketFrom(fallback.url));
    assert.equal(fallbackRes.res.status, 302);
    assert.equal(fallbackRes.res.headers.location, '/');

    const unknown = await redeem(ctx.port, 'not-a-ticket');
    assert.equal(unknown.res.status, 401);
    assert.equal(unknown.res.body, EXPIRED_LINK);
  } finally {
    await ctx.close();
  }
});

test('the proxy requires mc_web, forwards requests and rewrites Host and cookies', async () => {
  const seen = [];
  const upstream = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      const body = Buffer.concat(chunks).toString('utf8');
      const entry = {
        method: req.method,
        url: req.url,
        host: req.headers.host,
        cookie: req.headers.cookie,
        test: req.headers['x-test'],
        body,
      };
      seen.push(entry);
      res.writeHead(201, { 'Content-Type': 'text/plain', 'X-Upstream': 'yes' });
      res.end(
        `upstream ${entry.method} ${entry.url} ${entry.host} ${entry.cookie ?? '-'} ${entry.body}`,
      );
    });
  });
  await new Promise((resolve) => upstream.listen(0, '127.0.0.1', resolve));
  const upstreamPort = upstream.address().port;
  const ctx = await startWeb();
  try {
    const opened = await ctx.web.open({ port: upstreamPort, path: '/' }, 'dev1');
    const { res: redeemed, session } = await redeem(ctx.port, ticketFrom(opened.url));
    assert.equal(redeemed.status, 302);
    assert.ok(session);

    const noCookie = await request({ port: ctx.port, path: '/anything' });
    assert.equal(noCookie.status, 401);
    assert.match(noCookie.headers['content-type'], /^text\/plain/);
    const badCookie = await request({
      port: ctx.port,
      path: '/anything',
      headers: { Cookie: 'mc_web=unknown' },
    });
    assert.equal(badCookie.status, 401);

    const proxied = await request({
      port: ctx.port,
      path: '/api/echo?q=1&x=2',
      method: 'POST',
      headers: {
        Cookie: `a=1; mc_web=${session}; b=2`,
        'X-Test': 'kept',
        'Content-Type': 'text/plain',
      },
      body: 'hello body',
    });
    assert.equal(proxied.status, 201);
    assert.equal(proxied.headers['x-upstream'], 'yes');
    assert.equal(
      proxied.body,
      `upstream POST /api/echo?q=1&x=2 localhost:${upstreamPort} a=1; b=2 hello body`,
    );
    assert.deepEqual(seen[0], {
      method: 'POST',
      url: '/api/echo?q=1&x=2',
      host: `localhost:${upstreamPort}`,
      cookie: 'a=1; b=2',
      test: 'kept',
      body: 'hello body',
    });

    const onlyOwn = await request({
      port: ctx.port,
      path: '/no-cookie',
      headers: { Cookie: `mc_web=${session}` },
    });
    assert.equal(onlyOwn.status, 201);
    assert.equal(seen[1].cookie, undefined);
    assert.equal(onlyOwn.body, `upstream GET /no-cookie localhost:${upstreamPort} - `);
  } finally {
    await ctx.close();
    await closeServer(upstream);
  }
});

test('sessions expire after 12 hours', async () => {
  let clock = 1_700_000_000_000;
  const ctx = await startWeb({ now: () => clock });
  try {
    const opened = await ctx.web.open({ port: 5000 }, 'dev1');
    const { session } = await redeem(ctx.port, ticketFrom(opened.url));
    assert.ok(session);
    clock += 12 * 60 * 60 * 1000 + 1;
    const expired = await request({
      port: ctx.port,
      path: '/',
      headers: { Cookie: `mc_web=${session}` },
    });
    assert.equal(expired.status, 401);
    assert.match(expired.headers['content-type'], /^text\/plain/);
  } finally {
    await ctx.close();
  }
});

test('the proxy answers 502 when nothing listens on the port', async () => {
  const deadPort = await closedPort();
  const ctx = await startWeb();
  try {
    const opened = await ctx.web.open({ port: deadPort }, 'dev1');
    const { session } = await redeem(ctx.port, ticketFrom(opened.url));
    const res = await request({
      port: ctx.port,
      path: '/',
      headers: { Cookie: `mc_web=${session}` },
    });
    assert.equal(res.status, 502);
    assert.match(res.headers['content-type'], /^text\/plain/);
    assert.equal(res.body, `Nothing is running on port ${deadPort} on this machine.`);
  } finally {
    await ctx.close();
  }
});

test('WebSocket upgrades are proxied with the cookie and Host rewritten', async () => {
  let seen = null;
  const upstream = http.createServer();
  const wss = new WebSocketServer({ server: upstream });
  wss.on('connection', (ws, req) => {
    seen = { url: req.url, host: req.headers.host, cookie: req.headers.cookie };
    ws.on('message', (data) => ws.send(Buffer.concat([Buffer.from('echo:'), Buffer.from(data)])));
  });
  await new Promise((resolve) => upstream.listen(0, '127.0.0.1', resolve));
  const upstreamPort = upstream.address().port;
  const ctx = await startWeb();
  let client;
  try {
    const opened = await ctx.web.open({ port: upstreamPort }, 'dev1');
    const { session } = await redeem(ctx.port, ticketFrom(opened.url));
    client = new WebSocket(`ws://127.0.0.1:${ctx.port}/ws?x=1`, {
      headers: { Cookie: `foo=bar; mc_web=${session}` },
    });
    await new Promise((resolve, reject) => {
      client.once('open', resolve);
      client.once('error', reject);
    });
    const echoed = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('timed out waiting for echo')), 2000);
      client.once('message', (data) => {
        clearTimeout(timer);
        resolve(Buffer.from(data).toString('utf8'));
      });
      client.send('hi');
    });
    assert.equal(echoed, 'echo:hi');
    assert.deepEqual(seen, {
      url: '/ws?x=1',
      host: `localhost:${upstreamPort}`,
      cookie: 'foo=bar',
    });

    const rejected = await new Promise((resolve) => {
      const bad = new WebSocket(`ws://127.0.0.1:${ctx.port}/ws`);
      bad.once('unexpected-response', (req, res) => {
        const status = res.statusCode;
        res.resume();
        req.destroy();
        bad.terminate();
        resolve(status);
      });
      bad.once('open', () => resolve('opened'));
      bad.on('error', () => {});
    });
    assert.equal(rejected, 401);
  } finally {
    client?.terminate();
    for (const ws of wss.clients) ws.terminate();
    await new Promise((resolve) => wss.close(resolve));
    await ctx.close();
    await closeServer(upstream);
  }
});

test('revoke drops sessions and tickets for removed devices', async () => {
  const upstream = http.createServer((req, res) => {
    res.writeHead(200);
    res.end('ok');
  });
  await new Promise((resolve) => upstream.listen(0, '127.0.0.1', resolve));
  const upstreamPort = upstream.address().port;
  const ctx = await startWeb();
  try {
    const aOpened = await ctx.web.open({ port: upstreamPort }, 'devA');
    const a = await redeem(ctx.port, ticketFrom(aOpened.url));
    const bOpened = await ctx.web.open({ port: upstreamPort }, 'devB');
    const b = await redeem(ctx.port, ticketFrom(bOpened.url));
    const pending = ticketFrom((await ctx.web.open({ port: upstreamPort }, 'devA')).url);

    ctx.web.revoke(new Set(['devB']));

    const aRes = await request({
      port: ctx.port,
      path: '/',
      headers: { Cookie: `mc_web=${a.session}` },
    });
    assert.equal(aRes.status, 401);
    const bRes = await request({
      port: ctx.port,
      path: '/',
      headers: { Cookie: `mc_web=${b.session}` },
    });
    assert.equal(bRes.status, 200);
    assert.equal(bRes.body, 'ok');
    const pendingRes = await redeem(ctx.port, pending);
    assert.equal(pendingRes.res.status, 401);
  } finally {
    await ctx.close();
    await closeServer(upstream);
  }
});

test('web.open validates the port and path and reports unavailable when Serve is missing', async () => {
  const web = createWeb({
    publicHost: 'box.tail.ts.net',
    isServed: async () => true,
    reservedPorts: [4318, 4319, 5000],
  });
  for (const port of [0, 65536, 1.5, '80', null, undefined, 4318, 4319, 5000]) {
    await assert.rejects(web.open({ port }, 'dev1'), (err) => err.code === 'invalid');
  }
  await assert.rejects(
    web.open({ port: 5001, path: 'nope' }, 'dev1'),
    (err) => err.code === 'invalid',
  );
  await assert.rejects(
    web.open({ port: 5001, path: 42 }, 'dev1'),
    (err) => err.code === 'invalid',
  );
  for (const path of ['//evil.example/', '/\\evil.example/']) {
    await assert.rejects(web.open({ port: 5001, path }, 'dev1'), (err) => err.code === 'invalid');
  }
  const ok = await web.open({ port: 5001 }, 'dev1');
  assert.match(ok.url, /^https:\/\/box\.tail\.ts\.net:4319\/__mc\/open\?ticket=/);

  const off = createWeb({ publicHost: 'box.tail.ts.net', isServed: async () => false });
  await assert.rejects(
    off.open({ port: 5001 }, 'dev1'),
    (err) => err.code === 'unavailable' && err.message === SERVE_HINT,
  );
  const dev = createWeb({ publicHost: null, isServed: async () => true });
  await assert.rejects(
    dev.open({ port: 5001 }, 'dev1'),
    (err) => err.code === 'unavailable' && err.message === SERVE_HINT,
  );
});

test('server wiring exposes file.read and web.open on the socket', async () => {
  const dir = tempDir();
  const store = openStore({ dir: path.join(dir, 'state') });
  const file = path.join(dir, 'note.txt');
  fs.writeFileSync(file, 'from bridge');
  const hc = {
    onState(fn) {
      fn({ spaces: [], terminals: [], starters: [] });
      return () => {};
    },
    onTerminal: () => () => {},
    terminalInfo: (address) =>
      address === 't1'
        ? { terminal: address, pid: 1, cwd: dir, chat: null, title: '', startedAt: 1 }
        : null,
    agent: {},
    terminal: {},
    space: {},
    tab: {},
    folders: {},
  };
  const bridge = createBridgeServer({
    store,
    hc,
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
    usage: { get: () => null, stop() {} },
    pusher: null,
    dev: true,
    webPort: 0,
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
  let nextId = 1;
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
  function rpc(method, params) {
    const id = nextId;
    nextId += 1;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  }
  try {
    let hello = await rpc('hello', { app: 'test' });
    assert.ok(hello.features.includes('file'));
    for (let i = 0; i < 50 && !hello.features.includes('web'); i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 20));
      hello = await rpc('hello', { app: 'test' });
    }
    assert.ok(hello.features.includes('web'));

    const read = await rpc('file.read', { terminal: 't1', path: 'note.txt' });
    assert.equal(read.path, fs.realpathSync(file));
    assert.equal(read.name, 'note.txt');
    assert.equal(read.text, 'from bridge');
    assert.equal(read.size, 11);
    assert.equal(read.truncated, false);

    await assert.rejects(
      rpc('web.open', { port: 5000 }),
      (err) => err.code === 'unavailable' && err.message === SERVE_HINT,
    );
  } finally {
    ws.close();
    await new Promise((resolve) => ws.once('close', resolve));
    await bridge.shutdown();
    await new Promise((resolve) => bridge.server.close(resolve));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

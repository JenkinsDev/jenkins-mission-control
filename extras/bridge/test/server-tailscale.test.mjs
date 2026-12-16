import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPairLink,
  ensureTailscaleServe,
  inspectServePort,
  parseTailscaleStatus,
  readTailscaleStatus,
  TailscaleError,
  tailscaleHttpsUrl,
} from '../src/server/tailscale.mjs';

const STATUS_OK = {
  running: true,
  httpsServe: true,
  magicDns: 'box.tail.ts.net',
};

function serveRunner({ statusOut = 'null', serveCode = 0, serveStderr = '' } = {}) {
  const calls = [];
  const runner = async (args) => {
    calls.push(args);
    if (args[0] === 'serve' && args[1] === 'status') {
      return { code: 0, stdout: statusOut, stderr: '' };
    }
    return { code: serveCode, stdout: '', stderr: serveStderr };
  };
  return { calls, runner };
}

test('tailscale status parsing takes MagicDNS, login, and the HTTPS capability', async () => {
  const raw = JSON.stringify({
    BackendState: 'Running',
    Self: { DNSName: 'box.tail.ts.net.', UserID: 42, CapMap: { https: true } },
    User: { 42: { LoginName: 'me@example.com' } },
  });
  assert.deepEqual(parseTailscaleStatus(raw), {
    running: true,
    magicDns: 'box.tail.ts.net',
    login: 'me@example.com',
    httpsServe: true,
  });
  assert.equal(
    parseTailscaleStatus(
      JSON.stringify({
        BackendState: 'Stopped',
        Self: { DNSName: 'box.tail.ts.net', CapMap: {} },
      }),
    ).httpsServe,
    false,
  );
  const calls = [];
  const status = await readTailscaleStatus({
    runner: async (args) => {
      calls.push(args);
      return { code: 0, stdout: raw, stderr: '' };
    },
  });
  assert.deepEqual(calls, [['status', '--json']]);
  assert.equal(status.login, 'me@example.com');

  await assert.rejects(
    readTailscaleStatus({
      runner: async () => ({ code: 1, stdout: '', stderr: 'not logged in tskey-SECRET' }),
    }),
    (err) => err instanceof TailscaleError && !err.message.includes('tskey-SECRET'),
  );
});

test('ensureTailscaleServe checks HTTPS capability before touching Serve', async () => {
  const { calls, runner } = serveRunner();
  await assert.rejects(
    ensureTailscaleServe({
      port: 4318,
      status: { ...STATUS_OK, httpsServe: false },
      magicDns: 'box.tail.ts.net',
      runner,
    }),
    (err) => err.code === 'https-off',
  );
  assert.equal(calls.length, 0);
});

test('ensureTailscaleServe refuses a port already serving something else', async () => {
  const other = JSON.stringify({
    Web: {
      'box.tail.ts.net:4318': { Handlers: { '/': { Proxy: 'http://127.0.0.1:9999' } } },
    },
  });
  const { calls, runner } = serveRunner({ statusOut: other });
  await assert.rejects(
    ensureTailscaleServe({
      port: 4318,
      status: STATUS_OK,
      magicDns: 'box.tail.ts.net',
      runner,
    }),
    (err) => err.code === 'port-in-use',
  );
  assert.deepEqual(calls, [['serve', 'status', '--json']]);

  const tcp = JSON.stringify({ TCP: { 4318: { TCPForward: '127.0.0.1:9999' } } });
  assert.equal(inspectServePort(tcp, { servePort: 4318, localPort: 4318 }), 'other');

  await assert.rejects(
    ensureTailscaleServe({
      port: 4318,
      status: STATUS_OK,
      magicDns: 'box.tail.ts.net',
      runner: serveRunner({ statusOut: 'not-json' }).runner,
    }),
    (err) => err.code === 'serve-status-parse',
  );
});

test('ensureTailscaleServe runs the exact command and accepts an existing own route', async () => {
  const { calls, runner } = serveRunner();
  const result = await ensureTailscaleServe({
    port: 4318,
    status: STATUS_OK,
    magicDns: 'box.tail.ts.net',
    runner,
  });
  assert.equal(result.url, 'https://box.tail.ts.net:4318');
  assert.equal(result.already, false);
  assert.deepEqual(calls, [
    ['serve', 'status', '--json'],
    ['serve', '--bg', '--https=4318', 'http://127.0.0.1:4318'],
  ]);

  const ours = JSON.stringify({
    Web: {
      'box.tail.ts.net:4318': { Handlers: { '/': { Proxy: 'http://127.0.0.1:4318' } } },
    },
  });
  const own = serveRunner({ statusOut: ours });
  const second = await ensureTailscaleServe({
    port: 4318,
    status: STATUS_OK,
    magicDns: 'box.tail.ts.net',
    runner: own.runner,
  });
  assert.equal(second.already, true);
  assert.deepEqual(own.calls, [['serve', 'status', '--json']]);

  const otherPort = JSON.stringify({
    Web: {
      'box.tail.ts.net:443': { Handlers: { '/': { Proxy: 'http://127.0.0.1:9999' } } },
    },
  });
  const third = serveRunner({ statusOut: otherPort });
  await ensureTailscaleServe({
    port: 4318,
    status: STATUS_OK,
    magicDns: 'box.tail.ts.net',
    runner: third.runner,
  });
  assert.deepEqual(third.calls[1], [
    'serve',
    '--bg',
    '--https=4318',
    'http://127.0.0.1:4318',
  ]);
});

test('serve status with HTTPS true on TCP and our Web route is our own', async () => {
  const real = JSON.stringify({
    TCP: { 4318: { HTTPS: true } },
    Web: {
      'box.tail.ts.net:4318': { Handlers: { '/': { Proxy: 'http://127.0.0.1:4318' } } },
    },
  });
  assert.equal(inspectServePort(real, { servePort: 4318, localPort: 4318 }), 'ours');
  const { calls, runner } = serveRunner({ statusOut: real });
  const result = await ensureTailscaleServe({
    port: 4318,
    status: STATUS_OK,
    magicDns: 'box.tail.ts.net',
    runner,
  });
  assert.equal(result.already, true);
  assert.deepEqual(calls, [['serve', 'status', '--json']]);

  for (const tcp of [{ TCPForward: '127.0.0.1:9999' }, { TCPForward: '127.0.0.1:4318' }, {}]) {
    const status = JSON.stringify({ TCP: { 4318: tcp } });
    assert.equal(
      inspectServePort(status, { servePort: 4318, localPort: 4318 }),
      'other',
    );
  }
});

test('tailscale errors do not echo raw stderr', async () => {
  const { runner } = serveRunner({ serveCode: 1, serveStderr: 'permission denied tskey-SECRET' });
  await assert.rejects(
    ensureTailscaleServe({
      port: 4318,
      status: STATUS_OK,
      magicDns: 'box.tail.ts.net',
      runner,
    }),
    (err) => err.code === 'serve-failed' && !err.message.includes('tskey-SECRET'),
  );
});

test('pair links carry the https url, code and name', () => {
  const url = tailscaleHttpsUrl('box.tail.ts.net', 4318);
  assert.equal(url, 'https://box.tail.ts.net:4318');
  assert.equal(tailscaleHttpsUrl('box.tail.ts.net', 443), 'https://box.tail.ts.net');
  const link = buildPairLink({ url, code: 'ABCD123456', name: 'My Mac' });
  const parsed = new URL(link);
  assert.equal(parsed.protocol, 'missioncontrol:');
  assert.equal(parsed.searchParams.get('url'), url);
  assert.equal(parsed.searchParams.get('code'), 'ABCD123456');
  assert.equal(parsed.searchParams.get('name'), 'My Mac');
  assert.ok(link.startsWith('missioncontrol://pair?url='));
});

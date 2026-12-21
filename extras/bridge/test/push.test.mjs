import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createPusher, resolveFirebaseKeyPath } from '../src/server/push.mjs';

const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'mc-push-test-'));
}

function writeKey(dir, extra = '', mode = 0o600) {
  const keyPath = path.join(dir, 'firebase-service-account.json');
  const account = {
    type: 'service_account',
    project_id: 'mc-test-project',
    client_email: 'push@mc-test-project.iam.gserviceaccount.com',
    private_key: privateKey,
    token_uri: 'https://oauth2.googleapis.com/token',
    ...(extra ? JSON.parse(extra) : {}),
  };
  fs.writeFileSync(keyPath, JSON.stringify(account));
  fs.chmodSync(keyPath, mode);
  return keyPath;
}

function jsonResponse(status, data) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function makeFetch(handler) {
  const calls = [];
  const fetch = async (url, options = {}) => {
    calls.push({ url, options });
    return handler({ url, options }, calls.length - 1);
  };
  fetch.calls = calls;
  return fetch;
}

function verifyAssertion(body) {
  const params = new URLSearchParams(body);
  assert.equal(
    params.get('grant_type'),
    'urn:ietf:params:oauth:grant-type:jwt-bearer',
  );
  const assertion = params.get('assertion');
  const parts = assertion.split('.');
  assert.equal(parts.length, 3);
  const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString());
  const claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString());
  const signed = Buffer.from(`${parts[0]}.${parts[1]}`);
  const ok = crypto.verify(
    'RSA-SHA256',
    signed,
    publicKey,
    Buffer.from(parts[2], 'base64url'),
  );
  assert.equal(ok, true);
  return { header, claims };
}

test('resolveFirebaseKeyPath follows MC_FIREBASE_KEY, XDG and default', () => {
  const home = os.homedir();
  assert.equal(
    resolveFirebaseKeyPath({ MC_FIREBASE_KEY: '/etc/firebase.json', XDG_CONFIG_HOME: '/x' }),
    '/etc/firebase.json',
  );
  assert.equal(
    resolveFirebaseKeyPath({ MC_FIREBASE_KEY: '~/keys/firebase.json' }),
    path.join(home, 'keys', 'firebase.json'),
  );
  assert.equal(
    resolveFirebaseKeyPath({ XDG_CONFIG_HOME: '/tmp/xdg' }),
    path.join('/tmp/xdg', 'mission-control', 'firebase-service-account.json'),
  );
  assert.equal(
    resolveFirebaseKeyPath({ XDG_CONFIG_HOME: 'relative/xdg' }),
    path.join(home, '.config', 'mission-control', 'firebase-service-account.json'),
  );
  assert.equal(
    resolveFirebaseKeyPath({}),
    path.join(home, '.config', 'mission-control', 'firebase-service-account.json'),
  );
});

test('missing key file is unavailable without a log line', () => {
  const dir = tempDir();
  const logs = [];
  const pusher = createPusher({
    keyPath: path.join(dir, 'nope.json'),
    log: (line) => logs.push(line),
  });
  assert.equal(pusher.available, false);
  assert.deepEqual(logs, []);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('key with open permissions is refused and the log says why', () => {
  const dir = tempDir();
  const keyPath = writeKey(dir, '', 0o644);
  const logs = [];
  const pusher = createPusher({
    keyPath,
    log: (line) => logs.push(line),
  });
  assert.equal(pusher.available, false);
  assert.equal(logs.length, 1);
  assert.match(logs[0], /permissions/i);
  assert.match(logs[0], /0600/);
  assert.ok(!logs[0].includes('PRIVATE KEY'));
  assert.ok(!logs[0].includes('push@mc-test-project'));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('unparseable or incomplete key is unavailable with one log line', () => {
  const dir = tempDir();
  const badPath = path.join(dir, 'bad.json');
  fs.writeFileSync(badPath, '{not json SECRET-CONTENT');
  fs.chmodSync(badPath, 0o600);
  const logs = [];
  const bad = createPusher({ keyPath: badPath, log: (line) => logs.push(line) });
  assert.equal(bad.available, false);
  assert.equal(logs.length, 1);
  assert.ok(!logs[0].includes('SECRET-CONTENT'));

  const incompletePath = path.join(dir, 'incomplete.json');
  fs.writeFileSync(
    incompletePath,
    JSON.stringify({ project_id: 'p', private_key: 'SECRET-KEY' }),
  );
  fs.chmodSync(incompletePath, 0o600);
  const logs2 = [];
  const incomplete = createPusher({
    keyPath: incompletePath,
    log: (line) => logs2.push(line),
  });
  assert.equal(incomplete.available, false);
  assert.equal(logs2.length, 1);
  assert.ok(!logs2[0].includes('SECRET-KEY'));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('signs the JWT correctly and posts the FCM body for high and normal', async () => {
  const dir = tempDir();
  const keyPath = writeKey(dir);
  let clock = 1_700_000_000_000;
  const fetch = makeFetch(({ url }) => {
    if (url === 'https://oauth2.googleapis.com/token') {
      return jsonResponse(200, { access_token: 'access-1', expires_in: 3600 });
    }
    return jsonResponse(200, { name: 'projects/mc-test-project/messages/1' });
  });
  const logs = [];
  const pusher = createPusher({
    keyPath,
    fetch,
    now: () => clock,
    log: (line) => logs.push(line),
  });
  assert.equal(pusher.available, true);

  const high = await pusher.send('device-token-1', {
    environment: 'env-1',
    high: true,
  });
  assert.equal(high, 'sent');
  assert.equal(fetch.calls.length, 2);

  const tokenCall = fetch.calls[0];
  assert.equal(tokenCall.url, 'https://oauth2.googleapis.com/token');
  assert.equal(tokenCall.options.method, 'POST');
  assert.equal(
    tokenCall.options.headers['Content-Type'],
    'application/x-www-form-urlencoded',
  );
  const { header, claims } = verifyAssertion(tokenCall.options.body);
  assert.deepEqual(header, { alg: 'RS256', typ: 'JWT' });
  assert.equal(claims.iss, 'push@mc-test-project.iam.gserviceaccount.com');
  assert.equal(claims.scope, 'https://www.googleapis.com/auth/firebase.messaging');
  assert.equal(claims.aud, 'https://oauth2.googleapis.com/token');
  assert.equal(claims.iat, 1_700_000_000);
  assert.equal(claims.exp, 1_700_000_000 + 3600);

  const sendCall = fetch.calls[1];
  assert.equal(
    sendCall.url,
    'https://fcm.googleapis.com/v1/projects/mc-test-project/messages:send',
  );
  assert.equal(sendCall.options.method, 'POST');
  assert.equal(sendCall.options.headers.Authorization, 'Bearer access-1');
  assert.equal(sendCall.options.headers['Content-Type'], 'application/json');
  assert.deepEqual(JSON.parse(sendCall.options.body), {
    message: {
      token: 'device-token-1',
      data: { environment: 'env-1' },
      android: { priority: 'HIGH', ttl: '3600s' },
    },
  });

  const normal = await pusher.send('device-token-1', {
    environment: 'env-1',
    high: false,
  });
  assert.equal(normal, 'sent');
  assert.equal(fetch.calls.length, 3);
  assert.deepEqual(JSON.parse(fetch.calls[2].options.body), {
    message: {
      token: 'device-token-1',
      data: { environment: 'env-1' },
      android: { priority: 'NORMAL', ttl: '3600s' },
    },
  });
  assert.deepEqual(logs, []);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('access token is cached until 60 s before expiry, with one request in flight', async () => {
  const dir = tempDir();
  const keyPath = writeKey(dir);
  let clock = 1_700_000_000_000;
  let resolveToken;
  let firstTokenCall = true;
  const fetch = makeFetch(({ url }) => {
    if (url === 'https://oauth2.googleapis.com/token') {
      if (firstTokenCall) {
        firstTokenCall = false;
        return new Promise((resolve) => {
          resolveToken = () =>
            resolve(jsonResponse(200, { access_token: 'access-1', expires_in: 3600 }));
        });
      }
      return jsonResponse(200, { access_token: 'access-2', expires_in: 3600 });
    }
    return jsonResponse(200, {});
  });
  const pusher = createPusher({ keyPath, fetch, now: () => clock });

  const first = pusher.send('tok', { environment: 'e', high: true });
  const second = pusher.send('tok', { environment: 'e', high: false });
  await Promise.resolve();
  resolveToken();
  assert.deepEqual(await Promise.all([first, second]), ['sent', 'sent']);
  const tokenCalls = () =>
    fetch.calls.filter((c) => c.url === 'https://oauth2.googleapis.com/token').length;
  assert.equal(tokenCalls(), 1);

  clock += (3600 - 61) * 1000;
  assert.equal(await pusher.send('tok', { environment: 'e', high: true }), 'sent');
  assert.equal(tokenCalls(), 1);

  clock += 2 * 1000;
  assert.equal(await pusher.send('tok', { environment: 'e', high: true }), 'sent');
  assert.equal(tokenCalls(), 2);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('dead tokens are dropped: 404, UNREGISTERED, and 400 INVALID_ARGUMENT naming the token', async () => {
  const dir = tempDir();
  const keyPath = writeKey(dir);
  const cases = [
    { status: 404, body: { error: { status: 'NOT_FOUND' } } },
    {
      status: 400,
      body: {
        error: {
          status: 'INVALID_ARGUMENT',
          details: [{ errorCode: 'UNREGISTERED' }],
        },
      },
    },
    {
      status: 400,
      body: {
        error: {
          status: 'INVALID_ARGUMENT',
          message: 'The registration token is not a valid FCM registration token',
        },
      },
    },
  ];
  for (const scenario of cases) {
    const fetch = makeFetch(({ url }) => {
      if (url === 'https://oauth2.googleapis.com/token') {
        return jsonResponse(200, { access_token: 'access-1', expires_in: 3600 });
      }
      return jsonResponse(scenario.status, scenario.body);
    });
    const logs = [];
    const pusher = createPusher({
      keyPath,
      fetch,
      log: (line) => logs.push(line),
    });
    assert.equal(
      await pusher.send('device-token-1', { environment: 'e', high: true }),
      'dropped',
    );
    assert.deepEqual(logs, []);
  }
  fs.rmSync(dir, { recursive: true, force: true });
});

test('401 from FCM drops the cached token and retries once', async () => {
  const dir = tempDir();
  const keyPath = writeKey(dir);
  let tokenNumber = 0;
  const fetch = makeFetch(({ url }) => {
    if (url === 'https://oauth2.googleapis.com/token') {
      tokenNumber += 1;
      return jsonResponse(200, {
        access_token: `access-${tokenNumber}`,
        expires_in: 3600,
      });
    }
    const auth = fetch.calls[fetch.calls.length - 1].options.headers.Authorization;
    if (auth === 'Bearer access-1') return jsonResponse(401, {});
    return jsonResponse(200, {});
  });
  const logs = [];
  const pusher = createPusher({
    keyPath,
    fetch,
    log: (line) => logs.push(line),
  });
  assert.equal(
    await pusher.send('device-token-1', { environment: 'e', high: true }),
    'sent',
  );
  assert.equal(tokenNumber, 2);
  assert.equal(
    fetch.calls.filter((c) => c.url.startsWith('https://fcm.googleapis.com/')).length,
    2,
  );
  assert.deepEqual(logs, []);

  const always401 = makeFetch(({ url }) => {
    if (url === 'https://oauth2.googleapis.com/token') {
      return jsonResponse(200, { access_token: 'access-x', expires_in: 3600 });
    }
    return jsonResponse(401, {});
  });
  const logs2 = [];
  const failing = createPusher({
    keyPath,
    fetch: always401,
    log: (line) => logs2.push(line),
  });
  assert.equal(
    await failing.send('device-token-1', { environment: 'e', high: true }),
    'failed',
  );
  assert.equal(
    always401.calls.filter((c) => c.url.startsWith('https://fcm.googleapis.com/')).length,
    2,
  );
  assert.equal(logs2.length, 1);
  assert.match(logs2[0], /401/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('500, 429 and network errors fail with one log line naming the status only', async () => {
  const dir = tempDir();
  const keyPath = writeKey(dir);
  for (const status of [500, 429, 503]) {
    const fetch = makeFetch(({ url }) => {
      if (url === 'https://oauth2.googleapis.com/token') {
        return jsonResponse(200, { access_token: 'SECRET-ACCESS', expires_in: 3600 });
      }
      return jsonResponse(status, { error: 'SECRET-BODY' });
    });
    const logs = [];
    const pusher = createPusher({
      keyPath,
      fetch,
      log: (line) => logs.push(line),
    });
    assert.equal(
      await pusher.send('SECRET-DEVICE-TOKEN', { environment: 'e', high: true }),
      'failed',
    );
    assert.equal(logs.length, 1);
    assert.ok(logs[0].includes(String(status)));
    assert.ok(!logs[0].includes('SECRET-ACCESS'));
    assert.ok(!logs[0].includes('SECRET-DEVICE-TOKEN'));
    assert.ok(!logs[0].includes('SECRET-BODY'));
    assert.ok(!logs[0].includes('PRIVATE KEY'));
  }

  const networkFetch = makeFetch(({ url }) => {
    if (url === 'https://oauth2.googleapis.com/token') {
      return jsonResponse(200, { access_token: 'SECRET-ACCESS', expires_in: 3600 });
    }
    throw new Error('connection reset SECRET-DEVICE-TOKEN');
  });
  const logs = [];
  const pusher = createPusher({
    keyPath,
    fetch: networkFetch,
    log: (line) => logs.push(line),
  });
  assert.equal(
    await pusher.send('SECRET-DEVICE-TOKEN', { environment: 'e', high: true }),
    'failed',
  );
  assert.equal(logs.length, 1);
  assert.ok(!logs[0].includes('SECRET-DEVICE-TOKEN'));
  assert.ok(!logs[0].includes('PRIVATE KEY'));
  fs.rmSync(dir, { recursive: true, force: true });
});

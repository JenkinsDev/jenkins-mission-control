import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const FCM_SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';
const DEFAULT_TOKEN_URI = 'https://oauth2.googleapis.com/token';

export function resolveFirebaseKeyPath(env = process.env) {
  if (env.MC_FIREBASE_KEY) {
    const value = env.MC_FIREBASE_KEY;
    if (value.startsWith('~/')) return path.join(os.homedir(), value.slice(2));
    return value;
  }
  const xdg = env.XDG_CONFIG_HOME;
  if (typeof xdg === 'string' && path.isAbsolute(xdg)) {
    return path.join(xdg, 'mission-control', 'firebase-service-account.json');
  }
  return path.join(
    os.homedir(),
    '.config',
    'mission-control',
    'firebase-service-account.json',
  );
}

function base64url(value) {
  return Buffer.from(value).toString('base64url');
}

function loadServiceAccount(keyPath, log) {
  let stat;
  try {
    stat = fs.statSync(keyPath);
  } catch (err) {
    if (err && err.code === 'ENOENT') return null;
    log('push: Firebase key file could not be read');
    return null;
  }
  if ((stat.mode & 0o077) !== 0) {
    log(
      `push: ignoring Firebase key ${keyPath}: permissions are too open, set them to 0600`,
    );
    return null;
  }
  let raw;
  try {
    raw = fs.readFileSync(keyPath, 'utf8');
  } catch (err) {
    if (err && err.code === 'ENOENT') return null;
    log('push: Firebase key file could not be read');
    return null;
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    log(`push: ignoring Firebase key ${keyPath}: not valid JSON`);
    return null;
  }
  if (
    !parsed ||
    typeof parsed !== 'object' ||
    typeof parsed.project_id !== 'string' ||
    !parsed.project_id ||
    typeof parsed.client_email !== 'string' ||
    !parsed.client_email ||
    typeof parsed.private_key !== 'string' ||
    !parsed.private_key
  ) {
    log(
      `push: ignoring Firebase key ${keyPath}: missing project_id, client_email or private_key`,
    );
    return null;
  }
  return parsed;
}

export function createPusher({
  keyPath,
  fetch = globalThis.fetch,
  now = Date.now,
  log = () => {},
} = {}) {
  const account = loadServiceAccount(keyPath, log);
  if (!account) {
    return {
      available: false,
      async send() {
        return 'failed';
      },
    };
  }

  const tokenUri =
    typeof account.token_uri === 'string' && account.token_uri
      ? account.token_uri
      : DEFAULT_TOKEN_URI;
  const sendUrl = `https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`;

  let cachedToken = null;
  let cachedUntil = 0;
  let tokenRequest = null;

  function makeAssertion() {
    const iat = Math.floor(now() / 1000);
    const header = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
    const claims = base64url(
      JSON.stringify({
        iss: account.client_email,
        scope: FCM_SCOPE,
        aud: tokenUri,
        iat,
        exp: iat + 3600,
      }),
    );
    const unsigned = `${header}.${claims}`;
    const signature = crypto.sign(
      'RSA-SHA256',
      Buffer.from(unsigned),
      account.private_key,
    );
    return `${unsigned}.${signature.toString('base64url')}`;
  }

  async function fetchAccessToken() {
    const assertion = makeAssertion();
    const body = `grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=${assertion}`;
    let response;
    try {
      response = await fetch(tokenUri, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body,
      });
    } catch {
      log('push: token request failed: network error');
      return null;
    }
    if (!response.ok) {
      log(`push: token request failed with HTTP ${response.status}`);
      return null;
    }
    let data;
    try {
      data = await response.json();
    } catch {
      log('push: token request returned an unreadable response');
      return null;
    }
    if (!data || typeof data.access_token !== 'string' || !data.access_token) {
      log('push: token request returned no access token');
      return null;
    }
    const expiresIn = Number(data.expires_in) || 3600;
    cachedToken = data.access_token;
    cachedUntil = now() + Math.max(0, (expiresIn - 60) * 1000);
    return cachedToken;
  }

  async function getAccessToken() {
    if (cachedToken && now() < cachedUntil) return cachedToken;
    if (!tokenRequest) {
      tokenRequest = fetchAccessToken().finally(() => {
        tokenRequest = null;
      });
    }
    return tokenRequest;
  }

  function isDeadToken(status, error, token) {
    if (status === 404) return true;
    if (!error || typeof error !== 'object') return false;
    const details = Array.isArray(error.details) ? error.details : [];
    if (details.some((detail) => detail && detail.errorCode === 'UNREGISTERED')) {
      return true;
    }
    if (status === 400 && error.status === 'INVALID_ARGUMENT') {
      const message = typeof error.message === 'string' ? error.message : '';
      if (message.includes(token) || /token/i.test(message)) return true;
    }
    return false;
  }

  async function postMessage(token, environment, high) {
    const accessToken = await getAccessToken();
    if (!accessToken) return { result: 'failed' };
    let response;
    try {
      response = await fetch(sendUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          message: {
            token,
            data: { environment },
            android: { priority: high ? 'HIGH' : 'NORMAL', ttl: '3600s' },
          },
        }),
      });
    } catch {
      log('push: FCM request failed: network error');
      return { result: 'failed' };
    }
    if (response.status >= 200 && response.status < 300) {
      return { result: 'sent' };
    }
    let body = null;
    try {
      body = await response.json();
    } catch {
      body = null;
    }
    if (response.status === 401) {
      return { result: 'unauthorized' };
    }
    const error = body && typeof body === 'object' ? body.error : null;
    if (isDeadToken(response.status, error, token)) {
      return { result: 'dropped' };
    }
    log(`push: FCM request failed with HTTP ${response.status}`);
    return { result: 'failed' };
  }

  return {
    available: true,
    async send(token, { environment, high } = {}) {
      if (typeof token !== 'string' || !token) return 'dropped';
      const first = await postMessage(token, environment, high);
      if (first.result !== 'unauthorized') return first.result;
      cachedToken = null;
      cachedUntil = 0;
      const second = await postMessage(token, environment, high);
      if (second.result === 'unauthorized') {
        log('push: FCM request failed with HTTP 401');
        return 'failed';
      }
      return second.result;
    },
  };
}

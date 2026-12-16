import fs from 'node:fs';
import http from 'node:http';
import { WebSocketServer } from 'ws';
import {
  addDevice,
  consumePairing,
  matchToken,
  parseBearer,
} from './auth.mjs';
import {
  checkHostAndOrigin,
  checkLogin,
  HttpError,
  readJsonObject,
  writeJson,
} from './http.mjs';
import { MAX_SOCKET_BUFFERED } from './output-gate.mjs';
import { createSockets } from './socket.mjs';
import { createUsage } from './usage.mjs';

const pkg = JSON.parse(fs.readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));

const STATUS_TEXT = {
  400: 'Bad Request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  405: 'Method Not Allowed',
  413: 'Payload Too Large',
  426: 'Upgrade Required',
  500: 'Internal Server Error',
};

function methodNotAllowed(res, allow) {
  writeJson(
    res,
    405,
    { error: { code: 'invalid', message: 'Method is not allowed for this route.' } },
    { Allow: allow },
  );
}

export function createBridgeServer({
  store,
  hc,
  chat,
  kanban,
  usage,
  usagePath,
  version = pkg.version,
  dev = false,
  ownerLogin = null,
  magicDns = null,
  log = () => {},
  now = Date.now,
  pingIntervalMs = 20000,
  wsPingIntervalMs = 10000,
  wsPongTimeoutMs = 25000,
  stateThrottleMs = 150,
  maxBody = 64 * 1024,
  maxBuffered = MAX_SOCKET_BUFFERED,
} = {}) {
  if (!store) throw new Error('createBridgeServer needs a store.');
  const baseEnvironment = store.getEnvironment();
  const environment = {
    id: baseEnvironment.id,
    name: baseEnvironment.name,
    platform: process.platform,
    version,
  };
  const hostOptions = { magicDns };
  const loginOptions = { dev, ownerLogin };

  let baseState = null;
  let sockets;
  let closed = false;

  const usageReader =
    usage ??
    createUsage({
      path: usagePath,
      onChange: () => sockets?.broadcast('usage', {}),
    });

  function buildState() {
    const base = baseState && typeof baseState === 'object' ? baseState : {};
    return {
      ...base,
      at: Date.now(),
      environment: { ...environment },
      spaces: Array.isArray(base.spaces) ? base.spaces : [],
      terminals: Array.isArray(base.terminals) ? base.terminals : [],
      starters: Array.isArray(base.starters) ? base.starters : [],
      kanban: { available: Boolean(kanban?.isAvailable?.()) },
    };
  }

  sockets = createSockets({
    hc,
    chat,
    kanban,
    usage: usageReader,
    environment,
    buildState,
    log,
    pingIntervalMs,
    wsPingIntervalMs,
    wsPongTimeoutMs,
    stateThrottleMs,
    maxBuffered,
  });

  const unsubscribeState = hc?.onState?.((state) => {
    baseState = state;
    sockets.notifyStateChanged();
  });

  kanban?.start?.({
    onRev: (rev) => sockets.broadcast('kanban', { rev }),
    onAvailableChange: () => sockets.notifyStateChanged(),
  });
  usageReader.start?.();
  const stopDeviceWatch = store.watchDevices?.((ids) => {
    sockets.enforceDevices(new Set(ids));
  });

  function requireBearer(req) {
    const token = parseBearer(req.headers.authorization);
    const device = token ? matchToken(store, token) : null;
    if (!device) {
      throw new HttpError(401, 'unauthorized', 'A valid bearer token is required.');
    }
    return device;
  }

  function pairRequest(req, res) {
    return readJsonObject(req, { limit: maxBody })
      .then((body) => {
        if (typeof body.code !== 'string' || !body.code.trim()) {
          throw new HttpError(400, 'invalid', 'Pairing code is required.');
        }
        if (
          typeof body.device !== 'string' ||
          !body.device.trim() ||
          body.device.trim().length > 80 ||
          /[\u0000-\u001f\u007f]/.test(body.device)
        ) {
          throw new HttpError(400, 'invalid', 'Device name is required.');
        }
        const result = consumePairing(store, body.code, { now: now() });
        if (!result.ok) {
          const message =
            result.reason === 'expired'
              ? 'Pairing code has expired.'
              : result.reason === 'locked'
                ? 'Pairing code has too many attempts.'
                : result.reason === 'invalid'
                  ? 'Pairing code is wrong.'
                  : 'Pairing code is not active.';
          throw new HttpError(401, 'unauthorized', message);
        }
        const { token } = addDevice(store, {
          name: body.device.trim(),
          now: now(),
        });
        return { token, environment: { ...environment } };
      })
      .then((payload) => {
        writeJson(res, 200, payload);
        log(`${new Date().toISOString()} POST /pair 200`);
      });
  }

  async function handleRequest(req, res) {
    let pathname = '/';
    try {
      pathname = new URL(req.url, 'http://localhost').pathname;
    } catch {
      pathname = '/';
    }
    try {
      checkHostAndOrigin(req, hostOptions);
      if (pathname === '/health') {
        if (req.method !== 'GET') {
          methodNotAllowed(res, 'GET');
          log(`${new Date().toISOString()} ${req.method} /health 405`);
          return;
        }
        writeJson(res, 200, { name: 'mc-bridge', version });
        log(`${new Date().toISOString()} GET /health 200`);
        return;
      }
      if (pathname === '/pair') {
        checkLogin(req, loginOptions);
        if (req.method !== 'POST') {
          methodNotAllowed(res, 'POST');
          log(`${new Date().toISOString()} ${req.method} /pair 405`);
          return;
        }
        await pairRequest(req, res);
        return;
      }
      if (pathname === '/ws') {
        checkLogin(req, loginOptions);
        requireBearer(req);
        throw new HttpError(426, 'invalid', 'Use a WebSocket upgrade for /ws.');
      }
      checkLogin(req, loginOptions);
      requireBearer(req);
      throw new HttpError(404, 'not_found', 'Route was not found.');
    } catch (err) {
      if (res.writableEnded) return;
      if (err instanceof HttpError) {
        writeJson(res, err.status, { error: { code: err.code, message: err.message } });
        log(`${new Date().toISOString()} ${req.method} ${pathname} ${err.status}`);
        return;
      }
      if (!req.complete) req.resume();
      writeJson(res, 500, {
        error: { code: 'internal', message: 'Something went wrong on the bridge.' },
      });
      log(`${new Date().toISOString()} ${req.method} ${pathname} 500`);
    }
  }

  const server = http.createServer((req, res) => {
    handleRequest(req, res).catch(() => {
      if (!res.headersSent) {
        writeJson(res, 500, {
          error: { code: 'internal', message: 'Something went wrong on the bridge.' },
        });
      } else if (!res.writableEnded) {
        res.end();
      }
    });
  });

  const wss = new WebSocketServer({ noServer: true, maxPayload: 12 * 1024 * 1024 });

  function rejectUpgrade(socket, err) {
    const status = err instanceof HttpError ? err.status : 500;
    const code = err instanceof HttpError ? err.code : 'internal';
    const message =
      err instanceof HttpError ? err.message : 'Something went wrong on the bridge.';
    const body = JSON.stringify({ error: { code, message } });
    const response =
      `HTTP/1.1 ${status} ${STATUS_TEXT[status] || 'Error'}\r\n` +
      'Connection: close\r\n' +
      'Content-Type: application/json; charset=utf-8\r\n' +
      `Content-Length: ${Buffer.byteLength(body)}\r\n\r\n` +
      body;
    try {
      socket.end(response);
    } catch {
      socket.destroy();
    }
    log(`${new Date().toISOString()} ws ${status}`);
  }

  server.on('upgrade', (req, socket, head) => {
    let pathname = '/';
    try {
      pathname = new URL(req.url, 'http://localhost').pathname;
    } catch {
      pathname = '/';
    }
    try {
      checkHostAndOrigin(req, hostOptions);
      if (pathname !== '/ws') {
        throw new HttpError(404, 'not_found', 'Route was not found.');
      }
      if (req.method !== 'GET') {
        throw new HttpError(405, 'invalid', 'Use GET to upgrade.');
      }
      checkLogin(req, loginOptions);
      const device = requireBearer(req);
      if (closed) throw new HttpError(500, 'internal', 'Server is shutting down.');
      wss.handleUpgrade(req, socket, head, (ws) => {
        sockets.attach(ws, device);
      });
    } catch (err) {
      rejectUpgrade(socket, err);
    }
  });

  server.on('close', () => {
    // Cleanup is done by shutdown().
  });

  async function shutdown() {
    if (closed) return;
    closed = true;
    stopDeviceWatch?.();
    unsubscribeState?.();
    usageReader.stop?.();
    await kanban?.stop?.();
    await sockets.closeAll();
    for (const client of wss.clients) {
      try {
        client.terminate();
      } catch {
        // Already gone.
      }
    }
    try {
      wss.close();
    } catch {
      // Already closed.
    }
  }

  return { server, shutdown, environment: { ...environment }, buildState };
}

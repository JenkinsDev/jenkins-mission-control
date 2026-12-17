import crypto from 'node:crypto';
import http from 'node:http';
import net from 'node:net';

const TICKET_TTL_MS = 60 * 1000;
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const SESSION_MAX_AGE_SEC = 12 * 60 * 60;
const DEFAULT_RESERVED_PORTS = [4318, 4319];
const EXPIRED_LINK_MESSAGE = 'This link has expired. Open it again from the app.';
const NEEDS_LINK_MESSAGE = 'This page needs a link from the app.';
const SERVE_HINT = 'Run: tailscale serve --bg --https=4319 http://127.0.0.1:4319';

export class WebError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'WebError';
    this.code = code;
  }
}

function fail(code, message) {
  throw new WebError(code, message);
}

function randomToken() {
  return crypto.randomBytes(32).toString('base64url');
}

function cookieHeader(req) {
  const raw = req.headers.cookie;
  if (Array.isArray(raw)) return raw.join('; ');
  return typeof raw === 'string' ? raw : '';
}

function readCookie(header, name) {
  if (!header) return null;
  for (const part of String(header).split(';')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    if (part.slice(0, index).trim() === name) return part.slice(index + 1).trim();
  }
  return null;
}

function stripCookie(header, name) {
  if (!header) return null;
  const kept = String(header)
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean)
    .filter((part) => {
      const index = part.indexOf('=');
      const key = index === -1 ? part : part.slice(0, index);
      return key.trim() !== name;
    });
  return kept.length ? kept.join('; ') : null;
}

function sendText(res, status, text, headers = {}) {
  if (res.writableEnded) return;
  const body = Buffer.from(text, 'utf8');
  res.writeHead(status, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Length': body.length,
    ...headers,
  });
  res.end(body);
}

export function createWeb({
  store = null,
  now = Date.now,
  log = () => {},
  publicHost = null,
  isServed = async () => false,
  reservedPorts = DEFAULT_RESERVED_PORTS,
} = {}) {
  const tickets = new Map();
  const sessions = new Map();
  const reserved = new Set(DEFAULT_RESERVED_PORTS);
  for (const port of reservedPorts ?? []) reserved.add(Number(port));

  async function open(params, deviceId) {
    if (!params || typeof params !== 'object' || Array.isArray(params)) {
      fail('invalid', 'web.open needs a port.');
    }
    const { port } = params;
    if (!Number.isInteger(port) || port < 1 || port > 65535 || reserved.has(port)) {
      fail('invalid', 'That port cannot be opened.');
    }
    const requestedPath = params.path === undefined ? '/' : params.path;
    // "//host" and "/\host" would send the redirect after the ticket to another site.
    if (
      typeof requestedPath !== 'string' ||
      !requestedPath.startsWith('/') ||
      /^\/[\/\\]/.test(requestedPath)
    ) {
      fail('invalid', 'web.open path must start with /.');
    }
    let served = false;
    if (typeof publicHost === 'string' && publicHost) {
      try {
        served = Boolean(await isServed());
      } catch {
        served = false;
      }
    }
    if (!served) {
      fail('unavailable', SERVE_HINT);
    }
    const ticket = randomToken();
    tickets.set(ticket, {
      port,
      path: requestedPath,
      deviceId: deviceId ?? null,
      expires: now() + TICKET_TTL_MS,
    });
    return { url: `https://${publicHost}:4319/__mc/open?ticket=${ticket}` };
  }

  function sessionFor(req) {
    const id = readCookie(cookieHeader(req), 'mc_web');
    if (!id) return null;
    const session = sessions.get(id);
    if (!session) return null;
    if (now() >= session.expires) {
      sessions.delete(id);
      return null;
    }
    return session;
  }

  function handleTicket(req, res) {
    let ticket = null;
    try {
      const url = new URL(req.url || '/', 'http://localhost');
      ticket = url.searchParams.get('ticket');
    } catch {
      ticket = null;
    }
    const entry = ticket ? tickets.get(ticket) : null;
    if (!entry) {
      sendText(res, 401, EXPIRED_LINK_MESSAGE);
      return;
    }
    tickets.delete(ticket);
    if (now() >= entry.expires) {
      sendText(res, 401, EXPIRED_LINK_MESSAGE);
      return;
    }
    const id = randomToken();
    sessions.set(id, {
      port: entry.port,
      deviceId: entry.deviceId,
      expires: now() + SESSION_TTL_MS,
    });
    res.writeHead(302, {
      Location: entry.path,
      'Set-Cookie': `mc_web=${id}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${SESSION_MAX_AGE_SEC}`,
      'Content-Length': 0,
    });
    res.end();
  }

  function handleProxy(req, res, session) {
    const headers = {};
    for (const [name, value] of Object.entries(req.headers)) {
      if (value === undefined) continue;
      const lower = name.toLowerCase();
      if (lower === 'host' || lower === 'cookie') continue;
      headers[name] = value;
    }
    headers.host = `localhost:${session.port}`;
    const cookie = stripCookie(cookieHeader(req), 'mc_web');
    if (cookie) headers.cookie = cookie;

    const upstream = http.request({
      hostname: '127.0.0.1',
      port: session.port,
      method: req.method,
      path: req.url || '/',
      headers,
    });
    let responded = false;
    const failUpstream = () => {
      if (responded) {
        if (!res.writableEnded) res.destroy();
        return;
      }
      responded = true;
      if (!res.headersSent) {
        sendText(res, 502, `Nothing is running on port ${session.port} on this machine.`);
      } else if (!res.writableEnded) {
        res.destroy();
      }
    };
    upstream.on('response', (upstreamRes) => {
      responded = true;
      res.writeHead(upstreamRes.statusCode ?? 502, upstreamRes.headers);
      upstreamRes.on('error', () => {
        if (!res.writableEnded) res.destroy();
      });
      upstreamRes.pipe(res);
    });
    upstream.on('error', failUpstream);
    req.on('error', () => upstream.destroy());
    req.on('aborted', () => upstream.destroy());
    res.on('close', () => {
      if (!res.writableEnded) upstream.destroy();
    });
    req.pipe(upstream);
  }

  function handler(req, res) {
    try {
      let pathname = null;
      try {
        pathname = new URL(req.url || '/', 'http://localhost').pathname;
      } catch {
        pathname = null;
      }
      if (pathname === '/__mc/open' && req.method === 'GET') {
        handleTicket(req, res);
        return;
      }
      const session = sessionFor(req);
      if (!session) {
        sendText(res, 401, NEEDS_LINK_MESSAGE);
        return;
      }
      handleProxy(req, res, session);
    } catch {
      if (!res.headersSent) sendText(res, 500, 'Something went wrong.');
      else if (!res.writableEnded) res.destroy();
    }
  }

  function upgrade(req, socket, head) {
    try {
      const session = sessionFor(req);
      if (!session) {
        socket.on('error', () => {});
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n', () => socket.destroy());
        return;
      }
      const upstream = net.connect({ host: '127.0.0.1', port: session.port });
      let closed = false;
      const closeBoth = () => {
        if (closed) return;
        closed = true;
        socket.destroy();
        upstream.destroy();
      };
      upstream.on('error', closeBoth);
      socket.on('error', closeBoth);
      upstream.on('close', () => {
        if (!socket.destroyed) socket.destroy();
      });
      socket.on('close', () => {
        if (!upstream.destroyed) upstream.destroy();
      });
      upstream.on('connect', () => {
        if (closed) return;
        const lines = [`${req.method} ${req.url || '/'} HTTP/1.1`];
        const raw = req.rawHeaders || [];
        let hostWritten = false;
        for (let i = 0; i < raw.length; i += 2) {
          const name = String(raw[i]);
          const value = raw[i + 1] ?? '';
          const lower = name.toLowerCase();
          if (lower === 'host') {
            if (!hostWritten) {
              lines.push(`Host: localhost:${session.port}`);
              hostWritten = true;
            }
            continue;
          }
          if (lower === 'cookie') {
            const kept = stripCookie(String(value), 'mc_web');
            if (kept) lines.push(`${name}: ${kept}`);
            continue;
          }
          lines.push(`${name}: ${value}`);
        }
        if (!hostWritten) lines.push(`Host: localhost:${session.port}`);
        let payload = Buffer.from(`${lines.join('\r\n')}\r\n\r\n`, 'latin1');
        if (head && head.length) payload = Buffer.concat([payload, head]);
        upstream.write(payload);
        socket.pipe(upstream);
        upstream.pipe(socket);
      });
    } catch {
      try {
        socket.destroy();
      } catch {
        // Already gone.
      }
    }
  }

  function revoke(validDeviceIds) {
    const valid = validDeviceIds instanceof Set ? validDeviceIds : new Set(validDeviceIds ?? []);
    for (const [id, session] of sessions) {
      if (!valid.has(session.deviceId)) sessions.delete(id);
    }
    for (const [ticket, entry] of tickets) {
      if (!valid.has(entry.deviceId)) tickets.delete(ticket);
    }
  }

  return { open, handler, upgrade, revoke };
}

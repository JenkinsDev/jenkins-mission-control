export class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
  }
}

export function writeJson(res, status, body, extraHeaders = {}) {
  if (res.writableEnded) return;
  const payload = JSON.stringify(body);
  const headers = {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(payload),
    ...extraHeaders,
  };
  res.writeHead(status, headers);
  res.end(payload);
}

export function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function normalizeHostname(hostname) {
  return hostname.toLowerCase().replace(/\.$/, '');
}

export function checkHostAndOrigin(req, { magicDns = null } = {}) {
  const localPort = req.socket.localPort;
  const allowed = new Set(['localhost', '127.0.0.1']);
  if (magicDns) allowed.add(normalizeHostname(magicDns));
  const hostHeader = req.headers.host;
  if (typeof hostHeader !== 'string' || !hostHeader) {
    throw new HttpError(403, 'forbidden', 'Host header is required.');
  }
  const match = /^([^:/]+)(?::(\d+))?$/.exec(hostHeader.trim());
  if (!match) {
    throw new HttpError(403, 'forbidden', 'Host header is not allowed.');
  }
  const hostname = normalizeHostname(match[1]);
  const port = match[2] === undefined ? null : Number(match[2]);
  if (!allowed.has(hostname) || port !== Number(localPort)) {
    throw new HttpError(403, 'forbidden', 'Host header is not allowed.');
  }
  const originHeader = req.headers.origin;
  if (originHeader !== undefined) {
    if (typeof originHeader !== 'string' || !originHeader) {
      throw new HttpError(403, 'forbidden', 'Origin header is not allowed.');
    }
    let origin;
    try {
      origin = new URL(originHeader);
    } catch {
      throw new HttpError(403, 'forbidden', 'Origin header is not allowed.');
    }
    if (origin.protocol !== 'http:' && origin.protocol !== 'https:') {
      throw new HttpError(403, 'forbidden', 'Origin header is not allowed.');
    }
    const originName = normalizeHostname(origin.hostname);
    const originPort = origin.port
      ? Number(origin.port)
      : origin.protocol === 'https:'
        ? 443
        : 80;
    if (originName !== hostname || originPort !== Number(localPort)) {
      throw new HttpError(403, 'forbidden', 'Origin header is not allowed.');
    }
  }
  return hostname;
}

export function checkLogin(req, { dev = false, ownerLogin = null } = {}) {
  if (dev) return;
  const header = req.headers['tailscale-user-login'];
  if (
    !ownerLogin ||
    typeof header !== 'string' ||
    header.trim().toLowerCase() !== ownerLogin.trim().toLowerCase()
  ) {
    throw new HttpError(403, 'forbidden', 'Tailscale login is required.');
  }
}

export function readJsonObject(req, { limit = 64 * 1024 } = {}) {
  return new Promise((resolve, reject) => {
    const headerLength = req.headers['content-length'];
    const declared = headerLength === undefined ? 0 : Number(headerLength);
    if (Number.isFinite(declared) && declared > limit) {
      req.resume();
      reject(new HttpError(413, 'too_large', 'Request body is too large.'));
      return;
    }
    const mediaType = String(req.headers['content-type'] || '')
      .split(';')[0]
      .trim()
      .toLowerCase();
    if (mediaType !== 'application/json') {
      req.resume();
      reject(
        new HttpError(400, 'invalid', 'Requests with a body must use content-type: application/json.'),
      );
      return;
    }
    const chunks = [];
    let total = 0;
    let settled = false;
    function fail(err) {
      if (settled) return;
      settled = true;
      reject(err);
    }
    req.on('data', (chunk) => {
      if (settled) return;
      total += chunk.length;
      if (total > limit) {
        chunks.length = 0;
        req.removeAllListeners('data');
        req.resume();
        fail(new HttpError(413, 'too_large', 'Request body is too large.'));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (settled) return;
      settled = true;
      let parsed;
      try {
        parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      } catch {
        reject(new HttpError(400, 'invalid', 'Request body must be valid JSON.'));
        return;
      }
      if (!isPlainObject(parsed)) {
        reject(new HttpError(400, 'invalid', 'Request body must be a JSON object.'));
        return;
      }
      resolve(parsed);
    });
    req.on('error', () => fail(new HttpError(400, 'invalid', 'Request body could not be read.')));
    req.on('aborted', () => fail(new HttpError(400, 'invalid', 'Request was aborted.')));
  });
}

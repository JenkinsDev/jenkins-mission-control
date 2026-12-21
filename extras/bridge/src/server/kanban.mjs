import http from 'node:http';

export class KanbanError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'KanbanError';
    this.code = code;
  }
}

const ROUTES = [
  { method: 'GET', pattern: /^\/health$/, query: [] },
  { method: 'GET', pattern: /^\/changes$/, query: ['since'] },
  { method: 'GET', pattern: /^\/projects$/, query: ['archived'] },
  { method: 'POST', pattern: /^\/projects$/, query: [] },
  { method: 'GET', pattern: /^\/projects\/[^/]+$/, query: ['archived'] },
  { method: 'PATCH', pattern: /^\/projects\/[^/]+$/, query: [] },
  { method: 'DELETE', pattern: /^\/projects\/[^/]+$/, query: [] },
  { method: 'POST', pattern: /^\/projects\/[^/]+\/columns$/, query: [] },
  { method: 'PATCH', pattern: /^\/columns\/[^/]+$/, query: [] },
  { method: 'DELETE', pattern: /^\/columns\/[^/]+$/, query: ['move_to'] },
  { method: 'POST', pattern: /^\/columns\/[^/]+\/cards$/, query: [] },
  { method: 'GET', pattern: /^\/cards\/[^/]+$/, query: [] },
  { method: 'PATCH', pattern: /^\/cards\/[^/]+$/, query: [] },
  { method: 'DELETE', pattern: /^\/cards\/[^/]+$/, query: [] },
  { method: 'POST', pattern: /^\/cards\/[^/]+\/move$/, query: [] },
  { method: 'POST', pattern: /^\/cards\/[^/]+\/notes$/, query: [] },
  { method: 'POST', pattern: /^\/cards\/[^/]+\/items$/, query: [] },
  { method: 'POST', pattern: /^\/links$/, query: [] },
  { method: 'DELETE', pattern: /^\/links\/[^/]+$/, query: [] },
  { method: 'POST', pattern: /^\/projects\/[^/]+\/features$/, query: [] },
  { method: 'PATCH', pattern: /^\/features\/[^/]+$/, query: [] },
  { method: 'DELETE', pattern: /^\/features\/[^/]+$/, query: [] },
  { method: 'PATCH', pattern: /^\/notes\/[^/]+$/, query: [] },
  { method: 'DELETE', pattern: /^\/notes\/[^/]+$/, query: [] },
  { method: 'PATCH', pattern: /^\/items\/[^/]+$/, query: [] },
  { method: 'DELETE', pattern: /^\/items\/[^/]+$/, query: [] },
  { method: 'GET', pattern: /^\/callouts$/, query: ['agent', 'card', 'pending', 'limit'] },
  { method: 'POST', pattern: /^\/callouts\/read$/, query: [] },
  { method: 'PATCH', pattern: /^\/callouts\/[^/]+$/, query: [] },
];

export function checkKanbanRoute(method, path) {
  if (typeof method !== 'string' || typeof path !== 'string') {
    throw new KanbanError('invalid', 'Kanban method and path must be strings.');
  }
  const upper = method.toUpperCase();
  if (upper !== method) {
    throw new KanbanError('invalid', 'Kanban method must be uppercase.');
  }
  if (
    !path.startsWith('/') ||
    path.startsWith('//') ||
    path.includes('\\') ||
    /[\u0000-\u001f\u007f]/.test(path)
  ) {
    throw new KanbanError('invalid', 'Kanban path must be a local REST path.');
  }
  let url;
  try {
    url = new URL(path, 'http://127.0.0.1');
  } catch {
    throw new KanbanError('invalid', 'Kanban path is not valid.');
  }
  const rawPath = path.split('?')[0];
  if (url.origin !== 'http://127.0.0.1' || url.pathname !== rawPath) {
    throw new KanbanError('invalid', 'Kanban path is not valid.');
  }
  const route = ROUTES.find(
    (candidate) => candidate.method === upper && candidate.pattern.test(url.pathname),
  );
  if (!route) {
    throw new KanbanError('not_found', 'That kanban route is not available through the bridge.');
  }
  for (const key of url.searchParams.keys()) {
    if (!route.query.includes(key)) {
      throw new KanbanError('invalid', `Query parameter ${key} is not allowed on this route.`);
    }
  }
  return { method: upper, path: `${url.pathname}${url.search}` };
}

function requestRaw(
  { host, port },
  { method, path, body, timeoutMs = 30000, signal },
) {
  return new Promise((resolve, reject) => {
    const headers = { Host: `${host}:${port}` };
    let payload = null;
    if (body !== undefined) {
      payload = Buffer.from(JSON.stringify(body));
      headers['content-type'] = 'application/json';
      headers['content-length'] = String(payload.length);
    }
    const req = http.request(
      {
        hostname: host,
        port,
        path,
        method,
        headers,
      },
      (res) => {
        const chunks = [];
        let total = 0;
        res.on('data', (chunk) => {
          total += chunk.length;
          if (total > 32 * 1024 * 1024) {
            res.destroy(new KanbanError('unavailable', 'Kanban response was too large.'));
            return;
          }
          chunks.push(chunk);
        });
        res.on('aborted', () => {
          reject(new KanbanError('unavailable', 'The kanban server dropped the connection.'));
        });
        res.on('end', () => {
          const raw = Buffer.concat(chunks).toString('utf8');
          let parsed = null;
          if (raw.trim().length > 0) {
            try {
              parsed = JSON.parse(raw);
            } catch {
              parsed = raw;
            }
          }
          resolve({ status: res.statusCode ?? 0, body: parsed });
        });
        res.on('error', (err) => {
          reject(
            err instanceof KanbanError
              ? err
              : new KanbanError('unavailable', 'The kanban server dropped the connection.'),
          );
        });
      },
    );
    req.setTimeout(timeoutMs, () => {
      req.destroy(new KanbanError('unavailable', 'Kanban did not answer in time.'));
    });
    req.on('error', (err) => {
      if (signal?.aborted) {
        reject(new KanbanError('aborted', 'Request was cancelled.'));
      } else if (err instanceof KanbanError) {
        reject(err);
      } else {
        reject(new KanbanError('unavailable', 'The kanban server is not reachable.'));
      }
    });
    const onAbort = () => {
      req.destroy(new KanbanError('aborted', 'Request was cancelled.'));
    };
    if (signal) {
      if (signal.aborted) {
        onAbort();
        return;
      }
      signal.addEventListener('abort', onAbort, { once: true });
      req.on('close', () => signal.removeEventListener('abort', onAbort));
    }
    if (payload) req.write(payload);
    req.end();
  });
}

function wait(ms, setCancel) {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    timer.unref?.();
    setCancel(() => {
      clearTimeout(timer);
      resolve();
    });
  });
}

export function createKanbanClient({
  host = '127.0.0.1',
  port = 4317,
  retryMs = 1000,
  log = () => {},
} = {}) {
  let available = false;
  let currentRev = null;
  let closed = false;
  let started = false;
  let controller = null;
  let cancelWait = null;
  let loopPromise = null;
  let onRev = () => {};
  let onAvailableChange = () => {};

  function setAvailable(next) {
    if (next === available) return;
    available = next;
    onAvailableChange(next);
  }

  function start(handlers = {}) {
    if (handlers.onRev) onRev = handlers.onRev;
    if (handlers.onAvailableChange) onAvailableChange = handlers.onAvailableChange;
    if (started) return;
    started = true;
    closed = false;
    loopPromise = loop();
  }

  async function loop() {
    while (!closed) {
      controller = new AbortController();
      try {
        if (currentRev === null) {
          const result = await requestRaw(
            { host, port },
            { method: 'GET', path: '/health', timeoutMs: 5000, signal: controller.signal },
          );
          const rev = Number(result.body?.rev);
          if (result.status !== 200 || !Number.isFinite(rev)) {
            throw new KanbanError('unavailable', 'The kanban server is not healthy.');
          }
          currentRev = rev;
          setAvailable(true);
        } else {
          const result = await requestRaw(
            { host, port },
            {
              method: 'GET',
              path: `/changes?since=${currentRev}`,
              timeoutMs: 30000,
              signal: controller.signal,
            },
          );
          const rev = Number(result.body?.rev);
          if (result.status !== 200 || !Number.isFinite(rev)) {
            throw new KanbanError('unavailable', 'The kanban server is not healthy.');
          }
          setAvailable(true);
          if (rev !== currentRev) {
            currentRev = rev;
            onRev(rev);
          }
        }
      } catch (err) {
        if (closed || err?.code === 'aborted') break;
        setAvailable(false);
        await wait(retryMs, (cancel) => {
          cancelWait = cancel;
        });
        cancelWait = null;
      }
    }
  }

  async function stop() {
    closed = true;
    cancelWait?.();
    controller?.abort();
    await loopPromise?.catch(() => {});
  }

  return {
    start,
    stop,
    isAvailable: () => available,
    async request(params) {
      if (!params || typeof params !== 'object' || Array.isArray(params)) {
        throw new KanbanError('invalid', 'Kanban request must be an object.');
      }
      const route = checkKanbanRoute(params.method, params.path);
      let result;
      try {
        result = await requestRaw(
          { host, port },
          {
            method: route.method,
            path: route.path,
            body: params.body,
            timeoutMs: 30000,
          },
        );
      } catch (err) {
        if (err?.code === 'unavailable') setAvailable(false);
        throw err;
      }
      setAvailable(true);
      log(`kanban ${route.method} ${new URL(route.path, 'http://127.0.0.1').pathname} ${result.status}`);
      return result;
    },
  };
}

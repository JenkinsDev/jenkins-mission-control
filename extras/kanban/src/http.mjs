import http from 'node:http';
import { KanbanError, STATUS_BY_CODE } from './errors.mjs';
import { BODY_LIMIT, invalid, isPlainObject } from './validate.mjs';
import { createMcpHandler } from './mcp.mjs';

const CHANGE_TIMEOUT_MS = 25000;

function writeJson(res, status, body, extraHeaders = {}) {
  if (res.writableEnded) return;
  if (status === 204) {
    res.writeHead(204, extraHeaders);
    res.end();
    return;
  }
  const payload = JSON.stringify(body);
  const headers = {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(payload),
    ...extraHeaders,
  };
  res.writeHead(status, headers);
  res.end(payload);
}

function readRawBody(req, declaredLength) {
  return new Promise((resolve, reject) => {
    if (declaredLength > BODY_LIMIT) {
      req.resume();
      reject(new KanbanError('too_large', 'Request body can be at most 256 KiB.'));
      return;
    }
    const chunks = [];
    let total = 0;
    let settled = false;
    const fail = (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    };
    req.on('data', (chunk) => {
      if (settled) return;
      total += chunk.length;
      if (total > BODY_LIMIT) {
        fail(new KanbanError('too_large', 'Request body can be at most 256 KiB.'));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (settled) return;
      settled = true;
      resolve(Buffer.concat(chunks).toString('utf8'));
    });
    req.on('error', fail);
  });
}

function parseRestBody(raw) {
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    invalid('Request body must be valid JSON.');
  }
  if (!isPlainObject(parsed)) invalid('Request body must be a JSON object.');
  return parsed;
}

function decodeSegment(segment) {
  try {
    return decodeURIComponent(segment);
  } catch {
    throw new KanbanError('not_found', 'Route was not found.');
  }
}

function parseNumericId(text, what) {
  if (!/^\d+$/.test(text)) {
    throw new KanbanError('not_found', `${what} ${text} was not found.`);
  }
  return Number(text);
}

export function createHttpServer(store, { version, log = () => {} } = {}) {
  const handleMcp = createMcpHandler(store, { version });
  const pendingChanges = new Map();

  function answerChanges(res, rev) {
    const entry = pendingChanges.get(res);
    if (!entry) return;
    pendingChanges.delete(res);
    clearTimeout(entry.timer);
    writeJson(res, 200, { rev });
  }

  const unsubscribe = store.onChange((rev) => {
    for (const res of [...pendingChanges.keys()]) answerChanges(res, rev);
  });

  async function handleRequest(req, res) {
    const pathname = (() => {
      try {
        return new URL(req.url, 'http://127.0.0.1').pathname;
      } catch {
        return req.url || '/';
      }
    })();

    function send(status, body, extraHeaders = {}) {
      if (req.method === 'POST' || req.method === 'PATCH' || req.method === 'DELETE') {
        log(`${new Date().toISOString()} ${req.method} ${pathname} ${status}`);
      }
      writeJson(res, status, body, extraHeaders);
    }

    function methodNotAllowed(allow) {
      send(
        405,
        {
          error: {
            code: 'invalid',
            message: `Method ${req.method} is not allowed for ${pathname}.`,
          },
        },
        { Allow: allow },
      );
    }

    function sendError(err) {
      if (err instanceof KanbanError) {
        const status = STATUS_BY_CODE[err.code] || 500;
        send(status, { error: { code: err.code, message: err.message } });
        return;
      }
      console.error(err);
      send(500, {
        error: { code: 'internal', message: 'Something went wrong on the kanban server.' },
      });
    }

    try {
      const localPort = req.socket.localPort;
      const host = req.headers.host;
      if (host !== `127.0.0.1:${localPort}` && host !== `localhost:${localPort}`) {
        throw new KanbanError(
          'forbidden',
          'Host header must be 127.0.0.1 or localhost on this server port.',
        );
      }
      if (req.headers.origin !== undefined) {
        throw new KanbanError('forbidden', 'Origin header is not allowed.');
      }

      const contentLengthHeader = req.headers['content-length'];
      const declaredLength =
        contentLengthHeader === undefined ? 0 : Number(contentLengthHeader);
      const hasBody =
        req.headers['transfer-encoding'] !== undefined ||
        (Number.isFinite(declaredLength) && declaredLength > 0);

      let raw = '';
      if (hasBody) {
        const contentType = String(req.headers['content-type'] || '');
        const mediaType = contentType.split(';')[0].trim().toLowerCase();
        if (mediaType !== 'application/json') {
          req.resume();
          invalid('Requests with a body must use content-type: application/json.');
        }
        raw = await readRawBody(req, declaredLength);
      }

      let url;
      try {
        url = new URL(req.url, 'http://127.0.0.1');
      } catch {
        throw new KanbanError('not_found', 'Route was not found.');
      }

      if (url.pathname === '/mcp') {
        if (req.method !== 'POST') {
          methodNotAllowed('POST');
          return;
        }
        let parsed;
        try {
          parsed = JSON.parse(raw);
        } catch {
          send(200, {
            jsonrpc: '2.0',
            id: null,
            error: { code: -32700, message: 'Parse error.' },
          });
          return;
        }
        const outcome = handleMcp(parsed);
        if (outcome.status === 202) {
          if (!res.writableEnded) {
            res.writeHead(202, { 'content-type': 'application/json; charset=utf-8' });
            res.end();
          }
          if (req.method === 'POST') {
            log(`${new Date().toISOString()} ${req.method} ${url.pathname} 202`);
          }
          return;
        }
        send(outcome.status, outcome.body);
        return;
      }

      let parsedBody;
      let bodyParsed = false;
      const body = () => {
        if (!bodyParsed) {
          parsedBody = parseRestBody(raw);
          bodyParsed = true;
        }
        return parsedBody;
      };
      if (hasBody) body();

      const method = req.method;

      if (url.pathname === '/health') {
        if (method !== 'GET') return methodNotAllowed('GET');
        send(200, { name: 'mc-kanban', version, rev: store.getRev() });
        return;
      }

      if (url.pathname === '/changes') {
        if (method !== 'GET') return methodNotAllowed('GET');
        const sinceRaw = url.searchParams.get('since');
        const current = store.getRev();
        if (sinceRaw === null || !/^\d+$/.test(sinceRaw)) {
          send(200, { rev: current });
          return;
        }
        if (Number(sinceRaw) !== current) {
          send(200, { rev: current });
          return;
        }
        const timer = setTimeout(() => answerChanges(res, store.getRev()), CHANGE_TIMEOUT_MS);
        timer.unref?.();
        const entry = { timer };
        pendingChanges.set(res, entry);
        res.on('close', () => {
          if (pendingChanges.get(res) === entry) {
            clearTimeout(timer);
            pendingChanges.delete(res);
          }
        });
        return;
      }

      if (url.pathname === '/projects') {
        if (method === 'GET') {
          send(
            200,
            store.listProjects({ archived: url.searchParams.get('archived') === '1' }),
          );
          return;
        }
        if (method === 'POST') {
          send(201, store.createProject(body()));
          return;
        }
        return methodNotAllowed('GET, POST');
      }

      let match = url.pathname.match(/^\/projects\/([^/]+)$/);
      if (match) {
        const id = decodeSegment(match[1]);
        if (method === 'GET') {
          send(
            200,
            store.getBoard(id, { archived: url.searchParams.get('archived') === '1' }),
          );
          return;
        }
        if (method === 'PATCH') {
          send(200, store.updateProject(id, body()));
          return;
        }
        if (method === 'DELETE') {
          store.deleteProject(id);
          send(204);
          return;
        }
        return methodNotAllowed('GET, PATCH, DELETE');
      }

      match = url.pathname.match(/^\/projects\/([^/]+)\/columns$/);
      if (match) {
        if (method !== 'POST') return methodNotAllowed('POST');
        const id = decodeSegment(match[1]);
        send(201, store.createColumn(id, body()));
        return;
      }

      match = url.pathname.match(/^\/projects\/([^/]+)\/features$/);
      if (match) {
        if (method !== 'POST') return methodNotAllowed('POST');
        const id = decodeSegment(match[1]);
        send(201, store.createFeature(id, body()));
        return;
      }

      match = url.pathname.match(/^\/features\/([^/]+)$/);
      if (match) {
        if (method !== 'PATCH' && method !== 'DELETE') return methodNotAllowed('PATCH, DELETE');
        const id = parseNumericId(decodeSegment(match[1]), 'Feature');
        if (method === 'PATCH') {
          send(200, store.updateFeature(id, body()));
          return;
        }
        store.deleteFeature(id);
        send(204);
        return;
      }

      match = url.pathname.match(/^\/columns\/([^/]+)$/);
      if (match) {
        const idText = decodeSegment(match[1]);
        if (method === 'PATCH' || method === 'DELETE') {
          const id = parseNumericId(idText, 'Column');
          if (method === 'PATCH') {
            send(200, store.updateColumn(id, body()));
            return;
          }
          const moveRaw = url.searchParams.get('move_to');
          let moveTo;
          if (moveRaw !== null) {
            if (!/^\d+$/.test(moveRaw) || Number(moveRaw) < 1) {
              invalid('move_to must be a column id.');
            }
            moveTo = Number(moveRaw);
          }
          store.deleteColumn(id, { moveTo, actor: 'user' });
          send(204);
          return;
        }
        return methodNotAllowed('PATCH, DELETE');
      }

      match = url.pathname.match(/^\/columns\/([^/]+)\/cards$/);
      if (match) {
        if (method !== 'POST') return methodNotAllowed('POST');
        const id = parseNumericId(decodeSegment(match[1]), 'Column');
        send(201, store.createCard(id, body(), { actor: 'user' }));
        return;
      }

      match = url.pathname.match(/^\/cards\/([^/]+)$/);
      if (match) {
        const id = decodeSegment(match[1]);
        if (method === 'GET') {
          send(200, store.getCard(id));
          return;
        }
        if (method === 'PATCH') {
          send(200, store.updateCard(id, body(), { actor: 'user' }));
          return;
        }
        if (method === 'DELETE') {
          store.deleteCard(id);
          send(204);
          return;
        }
        return methodNotAllowed('GET, PATCH, DELETE');
      }

      match = url.pathname.match(/^\/cards\/([^/]+)\/move$/);
      if (match) {
        if (method !== 'POST') return methodNotAllowed('POST');
        const id = decodeSegment(match[1]);
        send(200, store.moveCard(id, body(), { actor: 'user' }));
        return;
      }

      match = url.pathname.match(/^\/cards\/([^/]+)\/notes$/);
      if (match) {
        if (method !== 'POST') return methodNotAllowed('POST');
        const id = decodeSegment(match[1]);
        send(201, store.addNote(id, body()));
        return;
      }

      match = url.pathname.match(/^\/cards\/([^/]+)\/items$/);
      if (match) {
        if (method !== 'POST') return methodNotAllowed('POST');
        const id = decodeSegment(match[1]);
        send(201, store.addItems(id, body(), { actor: 'user' }));
        return;
      }

      match = url.pathname.match(/^\/items\/([^/]+)$/);
      if (match) {
        if (method !== 'PATCH' && method !== 'DELETE') return methodNotAllowed('PATCH, DELETE');
        const id = parseNumericId(decodeSegment(match[1]), 'Item');
        if (method === 'PATCH') {
          send(200, store.updateItem(id, body(), { actor: 'user' }));
          return;
        }
        store.deleteItem(id);
        send(204);
        return;
      }

      match = url.pathname.match(/^\/notes\/([^/]+)$/);
      if (match) {
        if (method !== 'PATCH' && method !== 'DELETE') return methodNotAllowed('PATCH, DELETE');
        const id = parseNumericId(decodeSegment(match[1]), 'Note');
        if (method === 'PATCH') {
          send(200, store.updateNote(id, body()));
          return;
        }
        store.deleteNote(id);
        send(204);
        return;
      }

      if (url.pathname === '/callouts') {
        if (method === 'GET') {
          const agentRaw = url.searchParams.get('agent');
          const cardRaw = url.searchParams.get('card');
          const pendingRaw = url.searchParams.get('pending');
          const limitRaw = url.searchParams.get('limit');
          let pending;
          if (pendingRaw !== null) {
            if (pendingRaw !== '1') invalid('pending must be 1.');
            pending = true;
          }
          let limit;
          if (limitRaw !== null) {
            if (!/^\d+$/.test(limitRaw)) invalid('limit must be an integer from 1 to 500.');
            limit = Number(limitRaw);
          }
          const callouts = store.listCallouts({
            agent: agentRaw === null ? undefined : agentRaw,
            card: cardRaw === null ? undefined : cardRaw,
            pending,
            limit,
          });
          send(200, { callouts, rev: store.getRev() });
          return;
        }
        if (method === 'POST') {
          send(201, store.addCallout(body()));
          return;
        }
        return methodNotAllowed('GET, POST');
      }

      if (url.pathname === '/callouts/read') {
        if (method !== 'POST') return methodNotAllowed('POST');
        send(200, { read: store.markCalloutsRead(body()) });
        return;
      }

      match = url.pathname.match(/^\/callouts\/([^/]+)$/);
      if (match) {
        if (method !== 'PATCH') return methodNotAllowed('PATCH');
        const id = parseNumericId(decodeSegment(match[1]), 'Callout');
        send(200, store.updateCallout(id, body()));
        return;
      }

      if (url.pathname === '/links') {
        if (method !== 'POST') return methodNotAllowed('POST');
        send(201, store.addLink(body()));
        return;
      }

      match = url.pathname.match(/^\/links\/([^/]+)$/);
      if (match) {
        if (method !== 'DELETE') return methodNotAllowed('DELETE');
        store.removeLink(parseNumericId(decodeSegment(match[1]), 'Link'));
        send(204);
        return;
      }

      throw new KanbanError('not_found', 'Route was not found.');
    } catch (err) {
      if (!res.headersSent) {
        if (!req.complete) req.resume();
        sendError(err);
      } else if (!res.writableEnded) {
        res.end();
      }
    }
  }

  const server = http.createServer((req, res) => {
    handleRequest(req, res).catch((err) => {
      console.error(err);
      if (!res.headersSent) {
        writeJson(res, 500, {
          error: { code: 'internal', message: 'Something went wrong on the kanban server.' },
        });
      } else if (!res.writableEnded) {
        res.end();
      }
    });
  });

  server.on('close', () => {
    unsubscribe();
    for (const res of [...pendingChanges.keys()]) {
      const entry = pendingChanges.get(res);
      pendingChanges.delete(res);
      clearTimeout(entry.timer);
    }
  });

  function shutdown() {
    const rev = store.getRev();
    for (const res of [...pendingChanges.keys()]) answerChanges(res, rev);
  }

  return { server, shutdown };
}

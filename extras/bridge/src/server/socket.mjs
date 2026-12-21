import { createOutputGate, MAX_SOCKET_BUFFERED } from './output-gate.mjs';
import { isPlainObject } from './http.mjs';

const RPC_CODES = new Set([
  'invalid',
  'not_found',
  'conflict',
  'blocked',
  'unavailable',
  'unsupported',
  'internal',
]);

export class BridgeError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'BridgeError';
    this.code = code;
  }
}

function fail(code, message) {
  throw new BridgeError(code, message);
}

function errorFor(err) {
  if (err instanceof BridgeError) {
    return { code: err.code, message: err.message };
  }
  if (err && RPC_CODES.has(err.code)) {
    return {
      code: err.code,
      message: typeof err.message === 'string' && err.message ? err.message : 'Request failed.',
    };
  }
  return { code: 'internal', message: 'Something went wrong on the bridge.' };
}

const HC_METHODS = {
  'agent.send': ['agent', 'send'],
  'agent.keys': ['agent', 'keys'],
  'agent.menu': ['agent', 'menu'],
  'agent.choose': ['agent', 'choose'],
  'agent.interrupt': ['agent', 'interrupt'],
  'agent.upload': ['agent', 'upload'],
  'agent.close': ['agent', 'close'],
  'agent.start': ['agent', 'start'],
  'terminal.open': ['terminal', 'open'],
  'terminal.input': ['terminal', 'input'],
  'terminal.resize': ['terminal', 'resize'],
  'terminal.close': ['terminal', 'close'],
  'space.rename': ['space', 'rename'],
  'space.create': ['space', 'create'],
  'tab.rename': ['tab', 'rename'],
  'folders.search': ['folders', 'search'],
};

const FEATURES = ['state', 'chat', 'agent', 'terminal', 'space', 'tab', 'folders', 'kanban', 'usage', 'file', 'alerts', 'space.create'];
const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
const QUIET_OK_METHODS = new Set(['terminal.input', 'terminal.resize']);

export function createSockets({
  store = null,
  hc,
  chat,
  kanban,
  usage,
  files,
  web,
  webAvailable,
  pushAvailable = () => false,
  environment,
  buildState,
  log = () => {},
  pingIntervalMs = 20000,
  wsPingIntervalMs = 10000,
  wsPongTimeoutMs = 25000,
  stateThrottleMs = 150,
  maxBuffered = MAX_SOCKET_BUFFERED,
  pauseStream = (stream) => hc?.terminal?.pause?.(stream),
  resumeStream = (stream) => hc?.terminal?.resume?.(stream),
} = {}) {
  const connections = new Set();
  const streamOwners = new Map();
  const pendingStreamEvents = new Map();
  let pendingTerminalOpens = 0;
  let closed = false;

  function prunePendingEvents() {
    if (pendingTerminalOpens > 0) return;
    for (const stream of [...pendingStreamEvents.keys()]) {
      if (!streamOwners.has(stream)) pendingStreamEvents.delete(stream);
    }
  }

  function deliverTerminalEvent(conn, event) {
    if (!event || conn.closed) return;
    if (event.kind === 'data') {
      conn.sendTerminalData(event.stream, event.data);
    } else if (event.kind === 'size') {
      conn.sendJson({
        event: 'terminal.size',
        data: { stream: event.stream, cols: event.cols, rows: event.rows },
      });
    } else if (event.kind === 'closed') {
      streamOwners.delete(event.stream);
      conn.streams.delete(event.stream);
      conn.gates.get(event.stream)?.close();
      conn.gates.delete(event.stream);
      conn.sendJson({
        event: 'terminal.closed',
        data: { stream: event.stream, reason: event.reason ?? null },
      });
    }
  }

  const unsubscribeTerminal = hc?.onTerminal?.((event) => {
    if (!event || closed) return;
    const owner = streamOwners.get(event.stream);
    if (owner) {
      deliverTerminalEvent(owner, event);
      return;
    }
    if (pendingTerminalOpens > 0 || pendingStreamEvents.has(event.stream)) {
      let list = pendingStreamEvents.get(event.stream);
      if (!list) {
        list = [];
        pendingStreamEvents.set(event.stream, list);
      }
      list.push(event);
    }
  });

  const unsubscribeChat = chat?.onItems?.((event) => {
    if (!event || closed) return;
    for (const conn of connections) {
      if (conn.chats.has(String(event.chat))) {
        conn.sendJson({
          event: 'chat',
          data: { chat: event.chat, items: event.items },
        });
      }
    }
  });

  function logResult(method, outcome) {
    log(`${new Date().toISOString()} ${method} ${outcome}`);
  }

  async function dispatch(method, params, conn) {
    switch (method) {
      case 'hello': {
        const features = [...FEATURES];
        if (webAvailable?.()) features.push('web');
        if (pushAvailable?.()) features.push('push');
        return { environment: { ...environment }, features };
      }
      case 'push.register': {
        if (typeof params.token !== 'string' || params.token.length > 4096) {
          fail('invalid', 'push.register needs a token of at most 4096 characters.');
        }
        if (!conn.deviceId || typeof store?.setPushToken !== 'function') {
          fail('unavailable', 'Push registration is not available.');
        }
        store.setPushToken(conn.deviceId, params.token);
        return {};
      }
      case 'state.subscribe':
        conn.activateStateSubscription();
        return buildState();
      case 'chat.open': {
        if (typeof chat?.open !== 'function') fail('unsupported', 'Chat is not available.');
        const result = await chat.open(params);
        if (!result || result.chat === undefined) {
          throw new Error('chat.open returned no chat.');
        }
        const chatId = String(result.chat);
        if (conn.closed) {
          Promise.resolve(chat.close?.({ chat: result.chat })).catch(() => {});
        } else if (conn.chats.has(chatId)) {
          Promise.resolve(chat.close?.({ chat: result.chat })).catch(() => {});
        } else {
          conn.chats.add(chatId);
        }
        return {
          chat: result.chat,
          items: result.items,
          more: result.more,
          source: result.source,
        };
      }
      case 'chat.older': {
        if (typeof chat?.older !== 'function') fail('unsupported', 'Chat is not available.');
        return chat.older(params);
      }
      case 'chat.item': {
        if (typeof chat?.item !== 'function') fail('unsupported', 'Chat is not available.');
        return chat.item(params);
      }
      case 'chat.close': {
        if (params.chat !== undefined) {
          const chatId = String(params.chat);
          if (conn.chats.has(chatId)) {
            conn.chats.delete(chatId);
            if (typeof chat?.close === 'function') await chat.close({ chat: params.chat });
          }
        }
        return {};
      }
      case 'kanban.request': {
        if (typeof kanban?.request !== 'function') fail('unavailable', 'Kanban is not available.');
        if (typeof params.method !== 'string' || typeof params.path !== 'string') {
          fail('invalid', 'kanban.request needs method and path.');
        }
        return kanban.request(params);
      }
      case 'usage.get':
        return usage?.get ? usage.get() : null;
      case 'file.read': {
        if (typeof files?.read !== 'function') fail('unsupported', 'File reading is not available.');
        return files.read(params);
      }
      case 'web.open': {
        if (typeof web?.open !== 'function') fail('unsupported', 'Web pages are not available.');
        if (typeof webAvailable === 'function' && !webAvailable()) {
          fail('unavailable', 'Web pages are not available.');
        }
        return web.open(params, conn.deviceId);
      }
      default:
        break;
    }

    if (HC_METHODS[method]) {
      const [namespace, name] = HC_METHODS[method];
      const handler = hc?.[namespace]?.[name];
      if (typeof handler !== 'function') {
        fail('unavailable', `${method} is not available.`);
      }
      if (method === 'agent.upload') {
        if (typeof params.data !== 'string') fail('invalid', 'agent.upload needs base64 data.');
        if (Buffer.byteLength(params.data, 'base64') > MAX_UPLOAD_BYTES) {
          fail('invalid', 'Upload is larger than 8 MB.');
        }
      }
      if (method === 'terminal.open') {
        if (params.mode !== 'watch' && params.mode !== 'control') {
          fail('invalid', 'terminal.open mode must be watch or control.');
        }
        pendingTerminalOpens += 1;
        let result;
        try {
          result = await handler(params);
        } catch (err) {
          pendingTerminalOpens -= 1;
          prunePendingEvents();
          throw err;
        }
        if (!result || result.stream === undefined) {
          pendingTerminalOpens -= 1;
          prunePendingEvents();
          throw new Error('terminal.open returned no stream.');
        }
        const stream = result.stream;
        const answer = { stream, cols: result.cols, rows: result.rows };
        if (conn.closed) {
          pendingTerminalOpens -= 1;
          pendingStreamEvents.delete(stream);
          prunePendingEvents();
          Promise.resolve(hc?.terminal?.close?.({ stream })).catch(() => {});
          return answer;
        }
        conn.afterSend.push(() => {
          const buffered = pendingStreamEvents.get(stream);
          pendingStreamEvents.delete(stream);
          pendingTerminalOpens -= 1;
          prunePendingEvents();
          if (conn.closed) {
            Promise.resolve(hc?.terminal?.close?.({ stream })).catch(() => {});
            return;
          }
          conn.streams.add(stream);
          streamOwners.set(stream, conn);
          if (buffered) {
            for (const event of buffered) {
              if (conn.closed || !conn.streams.has(stream)) break;
              deliverTerminalEvent(conn, event);
            }
          }
        });
        return answer;
      }
      if (method === 'terminal.input' || method === 'terminal.resize' || method === 'terminal.close') {
        if (!conn.streams.has(params.stream)) fail('not_found', 'Unknown stream.');
      }
      const result = await handler(params);
      if (method === 'terminal.close') {
        const stream = params.stream;
        streamOwners.delete(stream);
        conn.streams.delete(stream);
        conn.gates.get(stream)?.close();
        conn.gates.delete(stream);
        return {};
      }
      return result ?? {};
    }

    fail('unsupported', `Method ${method} is not supported.`);
  }

  function attach(ws, device = null) {
    const conn = {
      ws,
      deviceId: device?.id ?? null,
      closed: false,
      subscribed: false,
      stateTimer: null,
      lastStateAt: 0,
      pingTimer: null,
      wsPingTimer: null,
      pongTimer: null,
      afterSend: [],
      chats: new Set(),
      streams: new Set(),
      gates: new Map(),

      touchPing() {
        if (conn.closed) return;
        if (conn.pingTimer) clearTimeout(conn.pingTimer);
        conn.pingTimer = setTimeout(() => {
          conn.pingTimer = null;
          if (conn.closed || ws.readyState !== ws.OPEN) return;
          try {
            ws.send(JSON.stringify({ event: 'ping' }));
          } catch {
            return;
          }
          conn.touchPing();
        }, pingIntervalMs);
        conn.pingTimer.unref?.();
      },

      resetPongDeadline() {
        if (conn.closed) return;
        if (conn.pongTimer) clearTimeout(conn.pongTimer);
        conn.pongTimer = setTimeout(() => {
          conn.pongTimer = null;
          conn.terminate();
        }, wsPongTimeoutMs);
        conn.pongTimer.unref?.();
      },

      sendJson(value) {
        if (conn.closed || ws.readyState !== ws.OPEN) return;
        try {
          ws.send(JSON.stringify(value));
          conn.touchPing();
        } catch {
          // The close handler will clean up.
        }
      },

      sendTerminalData(stream, data) {
        if (conn.closed || ws.readyState !== ws.OPEN) return;
        let gate = conn.gates.get(stream);
        if (!gate) {
          gate = createOutputGate({
            limit: maxBuffered,
            getBuffered: () => ws.bufferedAmount ?? 0,
            send: (chunk, done) => {
              const header = Buffer.alloc(4);
              header.writeUInt32LE(Number(stream) >>> 0, 0);
              const frame = Buffer.concat([header, chunk]);
              ws.send(frame, { binary: true }, () => done());
              conn.touchPing();
            },
            pause: () => pauseStream(stream),
            resume: () => resumeStream(stream),
          });
          conn.gates.set(stream, gate);
        }
        const chunk = Buffer.isBuffer(data) ? data : Buffer.from(data);
        gate.push(chunk);
      },

      activateStateSubscription() {
        conn.subscribed = true;
        conn.lastStateAt = Date.now();
      },

      scheduleState() {
        if (!conn.subscribed || conn.closed) return;
        const now = Date.now();
        const elapsed = now - conn.lastStateAt;
        if (elapsed >= stateThrottleMs) {
          sendStateNow();
          return;
        }
        if (conn.stateTimer) return;
        conn.stateTimer = setTimeout(() => {
          conn.stateTimer = null;
          if (conn.subscribed && !conn.closed) sendStateNow();
        }, stateThrottleMs - elapsed);
        conn.stateTimer.unref?.();
      },

      runAfterSend() {
        const queued = conn.afterSend.splice(0);
        for (const fn of queued) {
          try {
            fn();
          } catch {
            // A failed follow-up must not break the socket.
          }
        }
      },

      closeWith(code, reason) {
        if (conn.closed) return;
        cleanup();
        try {
          ws.close(code, reason);
        } catch {
          try {
            ws.terminate?.();
          } catch {
            // Already gone.
          }
        }
      },

      terminate() {
        if (conn.closed) return;
        cleanup();
        try {
          ws.terminate?.();
        } catch {
          // Already gone.
        }
      },
    };

    function cleanup() {
      if (conn.closed) return;
      conn.closed = true;
      connections.delete(conn);
      if (conn.pingTimer) clearTimeout(conn.pingTimer);
      if (conn.stateTimer) clearTimeout(conn.stateTimer);
      if (conn.wsPingTimer) clearInterval(conn.wsPingTimer);
      if (conn.pongTimer) clearTimeout(conn.pongTimer);
      conn.pingTimer = null;
      conn.stateTimer = null;
      conn.wsPingTimer = null;
      conn.pongTimer = null;
      conn.afterSend.length = 0;
      ws.off?.('drain', onDrain);
      ws._socket?.off?.('drain', onDrain);
      for (const gate of conn.gates.values()) gate.close();
      for (const stream of conn.streams) {
        streamOwners.delete(stream);
        Promise.resolve(hc?.terminal?.close?.({ stream })).catch(() => {});
      }
      conn.streams.clear();
      conn.gates.clear();
      for (const chatId of conn.chats) {
        Promise.resolve(chat?.close?.({ chat: chatId })).catch(() => {});
      }
      conn.chats.clear();
      prunePendingEvents();
    }

    function sendStateNow() {
      if (conn.closed || !conn.subscribed) return;
      conn.lastStateAt = Date.now();
      conn.sendJson({ event: 'state', data: buildState() });
    }

    const onDrain = () => {
      for (const gate of conn.gates.values()) gate.onDrain();
    };
    ws.on?.('drain', onDrain);
    ws._socket?.on?.('drain', onDrain);

    ws.on('pong', () => {
      if (conn.closed) return;
      conn.resetPongDeadline();
    });

    ws.on('message', async (data, isBinary) => {
      let request = null;
      if (isBinary) {
        conn.sendJson({
          id: null,
          error: { code: 'invalid', message: 'Requests must be JSON text frames.' },
        });
        logResult('?', 'invalid');
        return;
      }
      let text;
      try {
        text = Buffer.isBuffer(data) ? data.toString('utf8') : Buffer.from(data).toString('utf8');
      } catch {
        text = '';
      }
      try {
        request = JSON.parse(text);
      } catch {
        conn.sendJson({
          id: null,
          error: { code: 'invalid', message: 'Frame must be valid JSON.' },
        });
        logResult('?', 'invalid');
        return;
      }
      if (!isPlainObject(request)) {
        conn.sendJson({
          id: null,
          error: { code: 'invalid', message: 'Request must be a JSON object.' },
        });
        logResult('?', 'invalid');
        return;
      }
      const id = request.id ?? null;
      if (
        !('id' in request) ||
        (typeof id !== 'string' && typeof id !== 'number') ||
        typeof request.method !== 'string' ||
        request.method.length === 0
      ) {
        conn.sendJson({
          id,
          error: { code: 'invalid', message: 'Request needs an id and method.' },
        });
        logResult(typeof request.method === 'string' ? request.method : '?', 'invalid');
        return;
      }
      const params = request.params === undefined ? {} : request.params;
      if (!isPlainObject(params)) {
        conn.sendJson({
          id,
          error: { code: 'invalid', message: 'Params must be a JSON object.' },
        });
        logResult(request.method, 'invalid');
        return;
      }
      try {
        const result = await dispatch(request.method, params, conn);
        conn.sendJson({ id, result });
        conn.runAfterSend();
        if (!QUIET_OK_METHODS.has(request.method)) {
          logResult(request.method, 'ok');
        }
      } catch (err) {
        const error = errorFor(err);
        conn.sendJson({ id, error });
        logResult(request.method, `error ${error.code}`);
      }
    });

    ws.on('close', () => {
      cleanup();
    });
    ws.on('error', () => {});

    connections.add(conn);
    conn.touchPing();
    conn.resetPongDeadline();
    if (typeof ws.on === 'function') {
      conn.wsPingTimer = setInterval(() => {
        if (conn.closed || ws.readyState !== ws.OPEN) return;
        try {
          if (typeof ws.ping === 'function') ws.ping();
        } catch {
          conn.terminate();
        }
      }, wsPingIntervalMs);
      conn.wsPingTimer.unref?.();
    }
  }

  function broadcast(event, data) {
    if (closed) return;
    for (const conn of connections) {
      conn.sendJson({ event, data });
    }
  }

  function notifyStateChanged() {
    for (const conn of connections) conn.scheduleState();
  }

  function enforceDevices(validIds) {
    for (const conn of [...connections]) {
      if (conn.deviceId && !validIds.has(conn.deviceId)) {
        conn.closeWith(4401, 'Device revoked');
      }
    }
  }

  async function closeAll() {
    closed = true;
    unsubscribeTerminal?.();
    unsubscribeChat?.();
    for (const conn of [...connections]) {
      conn.closed = true;
      if (conn.pingTimer) clearTimeout(conn.pingTimer);
      if (conn.stateTimer) clearTimeout(conn.stateTimer);
      if (conn.wsPingTimer) clearInterval(conn.wsPingTimer);
      if (conn.pongTimer) clearTimeout(conn.pongTimer);
      for (const gate of conn.gates.values()) gate.close();
      for (const stream of conn.streams) {
        streamOwners.delete(stream);
        Promise.resolve(hc?.terminal?.close?.({ stream })).catch(() => {});
      }
      conn.streams.clear();
      conn.gates.clear();
      for (const chatId of conn.chats) {
        Promise.resolve(chat?.close?.({ chat: chatId })).catch(() => {});
      }
      conn.chats.clear();
      try {
        conn.ws.close(1001, 'Server shutting down');
      } catch {
        // Already closed.
      }
      connections.delete(conn);
    }
    streamOwners.clear();
    pendingStreamEvents.clear();
  }

  return { attach, broadcast, notifyStateChanged, enforceDevices, closeAll };
}

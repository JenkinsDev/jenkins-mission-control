import net from "node:net";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const KIND_DATA = 0;
const KIND_CREDIT = 1;
const KIND_CLOSE = 2;
const KIND_RESIZE = 3;
const KIND_FOCUS = 4;
const KIND_FACTS = 5;
const MAX_FRAME = 16 * 1024 * 1024;

export class HcError extends Error {
  constructor(message, code = "internal") {
    super(message);
    this.name = "HcError";
    this.code = code;
  }
}

function xdgHome(name, fallback) {
  const value = process.env[name];
  return value && value.startsWith("/") ? value : path.join(os.homedir(), fallback);
}

function configSocket(configHome) {
  const file = path.join(configHome, "herdr-core", "config.toml");
  let text;
  try { text = fs.readFileSync(file, "utf8"); } catch { return null; }
  for (const line of text.split(/\r?\n/)) {
    if (/^\s*\[/.test(line)) break;
    const m = /^\s*socket\s*=\s*["']([^"']+)["']\s*(?:#.*)?$/.exec(line);
    if (m) return m[1];
  }
  return null;
}

export function resolveSocketPath(override) {
  if (override) return override;
  if (process.env.HC_SOCKET) return process.env.HC_SOCKET;
  const configHome = xdgHome("XDG_CONFIG_HOME", ".config");
  const configured = configSocket(configHome);
  if (configured) return configured;
  const session = process.env.HC_SESSION || "default";
  const name = `${session}.sock`;
  if (process.env.XDG_RUNTIME_DIR) {
    return path.join(process.env.XDG_RUNTIME_DIR, "herdr-core", name);
  }
  const uid = typeof process.getuid === "function" ? process.getuid() : null;
  const runDir = uid == null ? null : `/run/user/${uid}`;
  if (runDir && fs.existsSync(runDir)) {
    return path.join(runDir, "herdr-core", name);
  }
  const stateHome = xdgHome("XDG_STATE_HOME", path.join(".local", "state"));
  return path.join(stateHome, "herdr-core", session, name);
}

export function resolveSharedPath(override) {
  if (override) return override;
  const configHome = xdgHome("XDG_CONFIG_HOME", ".config");
  return path.join(configHome, "herdr-app", "shared.json");
}

function encodeFrame(channel, kind, payload = Buffer.alloc(0)) {
  const body = Buffer.isBuffer(payload) ? payload : Buffer.from(payload);
  const head = Buffer.alloc(9);
  head.writeUInt32LE(channel, 0);
  head[4] = kind;
  head.writeUInt32LE(body.length, 5);
  return Buffer.concat([head, body]);
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function createClient({ socketPath, log } = {}) {
  const socketFile = resolveSocketPath(socketPath);
  let sock = null;
  let connected = false;
  let framed = false;
  let closed = false;
  let buf = Buffer.alloc(0);
  let nextId = 1;
  let hello = null;
  let retryDelay = 250;
  let retryTimer = null;
  let connecting = false;
  const pending = new Map();
  const channels = new Map();
  const early = new Map();
  const retired = new Set();
  const paused = new Set();
  const heldCredit = new Map();
  const connectListeners = new Set();
  const disconnectListeners = new Set();
  const eventListeners = new Set();

  function emit(listeners, ...args) {
    for (const fn of [...listeners]) {
      try { fn(...args); } catch (err) { log?.(`hc listener failed: ${err.message}`); }
    }
  }

  function sendFrame(channel, kind, payload) {
    if (!sock || !connected || sock.destroyed) return false;
    sock.write(encodeFrame(channel, kind, payload));
    return true;
  }

  function request(method, params = {}) {
    if (!connected) {
      return Promise.reject(new HcError("core is not connected", "unavailable"));
    }
    const id = nextId++;
    const body = Buffer.from(JSON.stringify({ jsonrpc: "2.0", id, method, params }));
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject, method });
      if (!sendFrame(0, KIND_DATA, body)) {
        pending.delete(id);
        reject(new HcError("core is not connected", "unavailable"));
      }
    });
  }

  function handleMessage(msg) {
    if (msg && msg.id != null && pending.has(msg.id)) {
      const p = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) {
        const code = msg.error.data?.kind || "internal";
        p.reject(new HcError(msg.error.message || "core error", code));
      } else {
        p.resolve(msg.result);
      }
      return;
    }
    if (msg && typeof msg.method === "string") {
      emit(eventListeners, msg);
    }
  }

  function handleClose(channel, payload) {
    const handler = channels.get(channel);
    channels.delete(channel);
    paused.delete(channel);
    heldCredit.delete(channel);
    if (!handler) return;
    let reason = null;
    if (payload && payload.length) {
      try { reason = JSON.parse(payload.toString("utf8")); } catch { reason = payload.toString("utf8"); }
    }
    try { handler.onClose?.(reason); } catch (err) { log?.(`hc close handler failed: ${err.message}`); }
  }

  function handleFrame(channel, kind, payload) {
    if (channel === 0 && kind === KIND_DATA) {
      let msg;
      try { msg = JSON.parse(payload.toString("utf8")); } catch { return; }
      handleMessage(msg);
      return;
    }
    if (channel !== 0 && retired.has(channel)) return;
    if (channel !== 0 && !channels.has(channel) && (kind === KIND_DATA || kind === KIND_CLOSE || kind === KIND_RESIZE)) {
      const queue = early.get(channel) ?? [];
      if (queue.length < 256) {
        queue.push({ kind, payload: Buffer.from(payload) });
        early.set(channel, queue);
      }
      return;
    }
    if (kind === KIND_DATA) {
      const handler = channels.get(channel);
      if (handler) {
        try { handler.onData?.(payload); } catch (err) { log?.(`hc stream handler failed: ${err.message}`); }
      }
      if (payload.length) {
        if (paused.has(channel)) {
          heldCredit.set(channel, (heldCredit.get(channel) ?? 0) + payload.length);
        } else {
          sendCredit(channel, payload.length);
        }
      }
      return;
    }
    if (kind === KIND_CLOSE) {
      handleClose(channel, payload);
      return;
    }
    if (kind === KIND_RESIZE) {
      if (payload.length >= 4) {
        const cols = payload.readUInt16LE(0);
        const rows = payload.readUInt16LE(2);
        channels.get(channel)?.onResize?.(cols, rows);
      }
      return;
    }
  }

  function drainFrames() {
    while (buf.length >= 9) {
      const channel = buf.readUInt32LE(0);
      const kind = buf[4];
      const len = buf.readUInt32LE(5);
      if (len > MAX_FRAME) {
        sock?.destroy();
        return;
      }
      if (buf.length < 9 + len) return;
      const payload = buf.subarray(9, 9 + len);
      buf = buf.subarray(9 + len);
      handleFrame(channel, kind, payload);
    }
  }

  function onData(chunk) {
    buf = buf.length ? Buffer.concat([buf, chunk]) : chunk;
    if (!framed) {
      const nl = buf.indexOf(10);
      if (nl < 0) return;
      const line = buf.subarray(0, nl).toString("utf8");
      buf = buf.subarray(nl + 1);
      let msg;
      try { msg = JSON.parse(line); } catch {
        sock?.destroy();
        return;
      }
      if (msg.error) {
        log?.(`hc hello failed: ${msg.error.message}`);
        sock?.destroy();
        return;
      }
      hello = msg.result;
      framed = true;
      connected = true;
      retryDelay = 250;
      connecting = false;
      for (const p of pending.values()) {
        if (p.method === "hello") p.resolve(hello);
      }
      for (const fn of [...connectListeners]) {
        try { fn(hello); } catch (err) { log?.(`hc connect listener failed: ${err.message}`); }
      }
      if (buf.length) drainFrames();
      return;
    }
    drainFrames();
  }

  function drop(socket, reason) {
    if (sock !== socket) return;
    const wasConnected = connected;
    sock = null;
    connected = false;
    framed = false;
    connecting = false;
    buf = Buffer.alloc(0);
    const error = new HcError("core connection lost", "unavailable");
    for (const [id, p] of pending) {
      pending.delete(id);
      p.reject(error);
    }
    early.clear();
    retired.clear();
    paused.clear();
    heldCredit.clear();
    const channelIds = [...channels.keys()];
    for (const id of channelIds) handleClose(id, null);
    if (wasConnected) emit(disconnectListeners, reason);
    scheduleReconnect();
  }

  function scheduleReconnect() {
    if (closed || retryTimer) return;
    const base = retryDelay;
    retryDelay = Math.min(30000, retryDelay * 2);
    const delay = Math.max(50, Math.min(30000, Math.round(base * (0.8 + Math.random() * 0.4))));
    retryTimer = setTimeout(() => {
      retryTimer = null;
      connect();
    }, delay);
  }

  function connect() {
    if (closed || connecting || connected) return;
    connecting = true;
    buf = Buffer.alloc(0);
    framed = false;
    const socket = net.connect(socketFile);
    sock = socket;
    socket.setNoDelay?.(true);
    socket.on("connect", () => {
      if (sock !== socket) return;
      const line = JSON.stringify({
        jsonrpc: "2.0",
        id: nextId++,
        method: "hello",
        params: { generation: 1, framed: true },
      });
      socket.write(`${line}\n`);
    });
    socket.on("data", (chunk) => {
      if (sock !== socket) return;
      onData(chunk);
    });
    socket.on("error", () => {
      // The close event follows; reconnect is scheduled there.
    });
    socket.on("close", () => {
      if (sock === socket) {
        if (!connected && connecting) connecting = false;
        drop(socket, "disconnected");
      }
    });
  }

  function sendCredit(channel, bytes) {
    if (!bytes) return;
    const payload = Buffer.alloc(4);
    payload.writeUInt32LE(bytes >>> 0, 0);
    sendFrame(channel, KIND_CREDIT, payload);
  }

  function sendClose(channel, reason) {
    const payload = reason === undefined ? Buffer.alloc(0) : Buffer.from(JSON.stringify(reason));
    sendFrame(channel, KIND_CLOSE, payload);
  }

  function sendResize(channel, cols, rows) {
    const payload = Buffer.alloc(4);
    payload.writeUInt16LE(cols & 0xffff, 0);
    payload.writeUInt16LE(rows & 0xffff, 2);
    sendFrame(channel, KIND_RESIZE, payload);
  }

  function sendFocus(channel, gained) {
    sendFrame(channel, KIND_FOCUS, Buffer.from([gained ? 1 : 0]));
  }

  function sendFacts(channel, facts) {
    sendFrame(channel, KIND_FACTS, Buffer.from(JSON.stringify(facts)));
  }

  function registerChannel(channel, handler) {
    retired.delete(channel);
    channels.set(channel, handler);
    const queue = early.get(channel);
    if (!queue) return;
    early.delete(channel);
    for (const item of queue) {
      if (!channels.has(channel)) break;
      handleFrame(channel, item.kind, item.payload);
    }
  }

  function unregisterChannel(channel) {
    channels.delete(channel);
    paused.delete(channel);
    heldCredit.delete(channel);
    if (channel !== 0) retired.add(channel);
  }

  function pauseChannel(channel) {
    if (channel === 0) return;
    paused.add(channel);
  }

  function resumeChannel(channel) {
    if (!paused.delete(channel) && !heldCredit.has(channel)) return;
    const held = heldCredit.get(channel) ?? 0;
    heldCredit.delete(channel);
    if (held) sendCredit(channel, held);
  }

  function onConnect(fn) {
    connectListeners.add(fn);
    return () => connectListeners.delete(fn);
  }

  function onDisconnect(fn) {
    disconnectListeners.add(fn);
    return () => disconnectListeners.delete(fn);
  }

  function onEvent(fn) {
    eventListeners.add(fn);
    return () => eventListeners.delete(fn);
  }

  function close() {
    closed = true;
    if (retryTimer) clearTimeout(retryTimer);
    retryTimer = null;
    const socket = sock;
    sock = null;
    connected = false;
    const error = new HcError("core connection closed", "unavailable");
    for (const [id, p] of pending) {
      pending.delete(id);
      p.reject(error);
    }
    early.clear();
    retired.clear();
    paused.clear();
    heldCredit.clear();
    for (const id of [...channels.keys()]) {
      const handler = channels.get(id);
      channels.delete(id);
      try { handler.onClose?.({ reason: "closed" }); } catch {}
    }
    socket?.destroy();
  }

  async function ready() {
    if (connected) return hello;
    while (!closed && !connected) await wait(20);
    if (closed) throw new HcError("core connection closed", "unavailable");
    return hello;
  }

  connect();

  return {
    get socketFile() { return socketFile; },
    get connected() { return connected; },
    get hello() { return hello; },
    ready,
    request,
    sendData: (channel, data) => sendFrame(channel, KIND_DATA, data),
    sendCredit,
    sendClose,
    sendResize,
    sendFocus,
    sendFacts,
    registerChannel,
    unregisterChannel,
    pauseChannel,
    resumeChannel,
    onConnect,
    onDisconnect,
    onEvent,
    close,
  };
}

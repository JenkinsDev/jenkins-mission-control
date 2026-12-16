import { HcError } from "./client.mjs";

export function createTerminals({ client, log } = {}) {
  const streams = new Map();
  const listeners = new Set();
  let nextStream = 1;
  let closed = false;

  function emit(event) {
    for (const fn of [...listeners]) {
      try { fn(event); } catch (err) { log?.(`terminal listener failed: ${err.message}`); }
    }
  }

  function features() {
    return Array.isArray(client.hello?.features) ? client.hello.features : [];
  }

  async function open({ terminal, cols, rows, mode, history } = {}) {
    if (!terminal) throw new HcError("terminal is required", "invalid");
    if (mode !== "watch" && mode !== "control") throw new HcError("mode must be watch or control", "invalid");
    if (!Number.isInteger(cols) || !Number.isInteger(rows) || cols <= 0 || rows <= 0) {
      throw new HcError("cols and rows must be positive integers", "invalid");
    }
    const params = { terminal, cols, rows };
    if (mode === "watch") {
      params.observe = true;
      if (features().includes("resize_notifications")) params.resize_notifications = true;
    }
    if (history != null) params.history = history;
    const result = await client.request("terminal.attach", params);
    if (!result || typeof result.channel !== "number") {
      throw new HcError("attach returned no channel", "internal");
    }
    const streamId = nextStream++;
    const channel = result.channel;
    const stream = {
      id: streamId,
      channel,
      terminal,
      mode,
      cols: result.terminal?.cols ?? cols,
      rows: result.terminal?.rows ?? rows,
    };
    streams.set(streamId, stream);
    client.registerChannel(channel, {
      onData: (payload) => {
        if (!streams.has(streamId)) return;
        emit({ stream: streamId, kind: "data", data: payload });
      },
      onResize: (newCols, newRows) => {
        if (!streams.has(streamId)) return;
        if (stream.cols === newCols && stream.rows === newRows) return;
        stream.cols = newCols;
        stream.rows = newRows;
        emit({ stream: streamId, kind: "size", cols: newCols, rows: newRows });
      },
      onClose: (reason) => {
        if (!streams.has(streamId)) return;
        streams.delete(streamId);
        let word = "closed";
        if (reason && typeof reason === "object") word = reason.reason ?? "closed";
        else if (typeof reason === "string") word = reason;
        else if (!client.connected) word = "disconnected";
        emit({ stream: streamId, kind: "closed", reason: word });
      },
    });
    return { stream: streamId, cols: stream.cols, rows: stream.rows };
  }

  function input({ stream, data } = {}) {
    const entry = streams.get(stream);
    if (!entry) throw new HcError("unknown stream", "not_found");
    if (entry.mode === "watch") throw new HcError("watch stream is read-only", "blocked");
    if (typeof data !== "string") throw new HcError("data must be base64", "invalid");
    const bytes = Buffer.from(data, "base64");
    client.sendData(entry.channel, bytes);
    return {};
  }

  function resize({ stream, cols, rows } = {}) {
    const entry = streams.get(stream);
    if (!entry) throw new HcError("unknown stream", "not_found");
    if (!Number.isInteger(cols) || !Number.isInteger(rows) || cols <= 0 || rows <= 0) {
      throw new HcError("cols and rows must be positive integers", "invalid");
    }
    if (entry.mode === "watch") return {};
    entry.cols = cols;
    entry.rows = rows;
    client.sendResize(entry.channel, cols, rows);
    return { cols, rows };
  }

  function close({ stream } = {}) {
    const entry = streams.get(stream);
    if (!entry) return {};
    streams.delete(stream);
    client.sendClose(entry.channel);
    client.unregisterChannel(entry.channel);
    return {};
  }

  function pause(stream) {
    const id = stream && typeof stream === "object" ? stream.stream : stream;
    const entry = streams.get(id);
    if (entry) client.pauseChannel(entry.channel);
    return {};
  }

  function resume(stream) {
    const id = stream && typeof stream === "object" ? stream.stream : stream;
    const entry = streams.get(id);
    if (entry) client.resumeChannel(entry.channel);
    return {};
  }

  function closeAll() {
    if (closed) return;
    closed = true;
    for (const entry of [...streams.values()]) {
      client.sendClose(entry.channel);
      client.unregisterChannel(entry.channel);
      emit({ stream: entry.id, kind: "closed", reason: "closed" });
    }
    streams.clear();
  }

  function onTerminal(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  return { open, input, resize, close, pause, resume, closeAll, onTerminal };
}

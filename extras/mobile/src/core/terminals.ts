import type { ConnectionHandle } from "./connection.ts";
import type {
  TerminalClosedData,
  TerminalOpenResult,
  TerminalSizeData,
} from "./protocol.ts";

export type TerminalMode = "watch" | "control";

export interface OpenTerminalOptions {
  terminal: string;
  cols: number;
  rows: number;
  mode: TerminalMode;
  onBytes(bytes: Uint8Array, reset?: boolean): void;
  onSize?(cols: number, rows: number): void;
  onClosed?(reason: string | null): void;
  onClear?(): void;
}

export interface TerminalHandle {
  input(data: string | Uint8Array): Promise<void>;
  resize(cols: number, rows: number): Promise<void>;
  setMode(mode: TerminalMode): Promise<void>;
  close(): Promise<void>;
}

const BASE64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

function utf8Bytes(text: string): Uint8Array {
  const out: number[] = [];
  for (let i = 0; i < text.length; i += 1) {
    const code = text.codePointAt(i) ?? 0;
    if (code > 0xffff) i += 1;
    if (code < 0x80) {
      out.push(code);
    } else if (code < 0x800) {
      out.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code < 0x10000) {
      out.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    } else {
      out.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f),
      );
    }
  }
  return Uint8Array.from(out);
}

function base64(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    out += BASE64[a >> 2];
    out += BASE64[((a & 3) << 4) | (b >> 4)];
    out += i + 1 < bytes.length ? BASE64[((b & 15) << 2) | (c >> 6)] : "=";
    out += i + 2 < bytes.length ? BASE64[c & 63] : "=";
  }
  return out;
}

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export function openTerminal(
  connection: ConnectionHandle,
  options: OpenTerminalOptions,
): TerminalHandle {
  let cols = options.cols;
  let rows = options.rows;
  let mode = options.mode;
  let disposed = false;
  let stream: number | null = null;
  let opening = false;
  let attempt = 0;
  let epoch = connection.getSnapshot().epoch;
  let pendingReset = false;

  const pendingBytes = new Map<number, Uint8Array[]>();
  const pendingSizes = new Map<number, { cols: number; rows: number }>();
  const pendingClosed = new Map<number, string | null>();

  function emitBytes(bytes: Uint8Array): void {
    if (pendingReset) {
      pendingReset = false;
      options.onBytes(bytes, true);
    } else {
      options.onBytes(bytes, false);
    }
  }

  function requestClose(streamId: number): void {
    void connection
      .request("terminal.close", { stream: streamId })
      .catch(() => {});
  }

  function clearPending(): void {
    pendingBytes.clear();
    pendingSizes.clear();
    pendingClosed.clear();
  }

  function attach(): Promise<void> {
    if (disposed) return Promise.resolve();
    const myAttempt = ++attempt;
    const epochAtStart = connection.getSnapshot().epoch;
    const sentCols = cols;
    const sentRows = rows;
    const sentMode = mode;
    opening = true;
    clearPending();
    return connection
      .request<TerminalOpenResult>("terminal.open", {
        terminal: options.terminal,
        cols: sentCols,
        rows: sentRows,
        mode: sentMode,
      })
      .then(
        (result) => {
          if (disposed || myAttempt !== attempt) {
            requestClose(result.stream);
            return;
          }
          opening = false;
          stream = result.stream;
          options.onSize?.(result.cols, result.rows);
          const bufferedSize = pendingSizes.get(result.stream);
          if (bufferedSize) options.onSize?.(bufferedSize.cols, bufferedSize.rows);
          const buffered = pendingBytes.get(result.stream) ?? [];
          const hadClosed = pendingClosed.has(result.stream);
          const closedReason = pendingClosed.get(result.stream);
          clearPending();
          for (const chunk of buffered) emitBytes(chunk);
          if (hadClosed) {
            stream = null;
            options.onClosed?.(closedReason ?? null);
          }
          if (cols !== result.cols || rows !== result.rows) {
            void connection
              .request("terminal.resize", { stream: result.stream, cols, rows })
              .catch(() => {});
          }
        },
        (err) => {
          if (disposed || myAttempt !== attempt) return;
          opening = false;
          const snap = connection.getSnapshot();
          if (snap.status === "online" && snap.epoch === epochAtStart) {
            options.onClosed?.(messageOf(err));
          }
        },
      )
      .then(() => undefined);
  }

  function reattach(clearView: boolean, closeOldStream: boolean): Promise<void> {
    if (disposed) return Promise.resolve();
    if (clearView) {
      pendingReset = true;
      options.onClear?.();
    }
    const old = stream;
    stream = null;
    if (closeOldStream && old !== null) requestClose(old);
    pendingBytes.clear();
    pendingSizes.clear();
    pendingClosed.clear();
    return attach();
  }

  const unsubscribeState = connection.subscribe(() => {
    if (disposed) return;
    const snap = connection.getSnapshot();
    if (snap.epoch !== epoch) {
      epoch = snap.epoch;
      if (snap.status === "online") {
        void reattach(true, false);
      } else {
        stream = null;
      }
    } else if (snap.status !== "online") {
      stream = null;
    }
  });

  const unsubscribeBinary = connection.onBinary((streamId, bytes) => {
    if (disposed) return;
    if (stream !== null && streamId === stream) {
      emitBytes(bytes);
      return;
    }
    if (opening) {
      const list = pendingBytes.get(streamId);
      if (list) list.push(bytes);
      else pendingBytes.set(streamId, [bytes]);
    }
  });

  const unsubscribeEvent = connection.onEvent((event, data) => {
    if (disposed || !data || typeof data !== "object") return;
    if (event === "terminal.size") {
      const size = data as TerminalSizeData;
      if (stream !== null && size.stream === stream) {
        cols = size.cols;
        rows = size.rows;
        options.onSize?.(size.cols, size.rows);
      } else if (opening) {
        pendingSizes.set(size.stream, { cols: size.cols, rows: size.rows });
      }
      return;
    }
    if (event === "terminal.closed") {
      const closed = data as TerminalClosedData;
      if (stream !== null && closed.stream === stream) {
        stream = null;
        options.onClosed?.(closed.reason ?? null);
      } else if (opening) {
        pendingClosed.set(closed.stream, closed.reason ?? null);
      }
    }
  });

  void attach();

  function input(data: string | Uint8Array): Promise<void> {
    if (disposed || stream === null) return Promise.resolve();
    const bytes = typeof data === "string" ? utf8Bytes(data) : data;
    return connection
      .request("terminal.input", { stream, data: base64(bytes) })
      .then(
        () => undefined,
        () => undefined,
      );
  }

  function resize(nextCols: number, nextRows: number): Promise<void> {
    if (nextCols <= 0 || nextRows <= 0) return Promise.resolve();
    cols = nextCols;
    rows = nextRows;
    if (disposed || stream === null) return Promise.resolve();
    return connection
      .request("terminal.resize", { stream, cols, rows })
      .then(
        () => undefined,
        () => undefined,
      );
  }

  function setMode(nextMode: TerminalMode): Promise<void> {
    if (disposed || nextMode === mode) return Promise.resolve();
    mode = nextMode;
    return reattach(true, true);
  }

  function close(): Promise<void> {
    if (disposed) return Promise.resolve();
    disposed = true;
    unsubscribeState();
    unsubscribeBinary();
    unsubscribeEvent();
    clearPending();
    const old = stream;
    stream = null;
    opening = false;
    if (old === null) return Promise.resolve();
    return connection
      .request("terminal.close", { stream: old })
      .then(
        () => undefined,
        () => undefined,
      );
  }

  return { input, resize, setMode, close };
}

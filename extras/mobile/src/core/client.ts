import type { Clock } from "./clock.ts";
import { decodeBinaryFrame } from "./protocol.ts";
import type { RpcErrorBody, WireRequest } from "./protocol.ts";

export interface SocketMessageEvent {
  data: unknown;
}

export interface SocketCloseEvent {
  code?: number;
  reason?: string;
}

export interface SocketLike {
  onopen: (() => void) | null;
  onmessage: ((event: SocketMessageEvent) => void) | null;
  onclose: ((event: SocketCloseEvent) => void) | null;
  onerror: ((event: unknown) => void) | null;
  send(data: string): void;
  close(): void;
}

export type SocketFactory = (
  url: string,
  headers: Record<string, string>,
) => SocketLike | Promise<SocketLike>;

export class RpcError extends Error {
  code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "RpcError";
    this.code = code;
  }
}

export interface ClientClose {
  code?: number;
  reason?: string;
}

export interface RequestOptions {
  timeoutMs?: number;
}

export interface Client {
  readonly socket: SocketLike;
  request<T = unknown>(method: string, params?: unknown, options?: RequestOptions): Promise<T>;
  onOpen(listener: () => void): () => void;
  onClose(listener: (info: ClientClose) => void): () => void;
  onEvent(listener: (event: string, data: unknown) => void): () => void;
  onBinary(listener: (stream: number, bytes: Uint8Array) => void): () => void;
  close(): void;
  isClosed(): boolean;
  lastFrameAt(): number;
}

export interface ClientOptions {
  socket: SocketLike;
  clock: Clock;
  timeoutMs?: number;
}

const DEFAULT_TIMEOUT_MS = 15_000;

export function createClient(options: ClientOptions): Client {
  const { socket, clock } = options;
  const defaultTimeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  let nextId = 1;
  let closed = false;
  let lastFrame = clock.now();

  interface Pending {
    resolve: (value: unknown) => void;
    reject: (err: Error) => void;
    timer: unknown;
  }
  const pending = new Map<number, Pending>();
  const openListeners = new Set<() => void>();
  const closeListeners = new Set<(info: ClientClose) => void>();
  const eventListeners = new Set<(event: string, data: unknown) => void>();
  const binaryListeners = new Set<(stream: number, bytes: Uint8Array) => void>();

  function rejectPending(message: string): void {
    for (const [id, entry] of pending) {
      pending.delete(id);
      clock.clearTimeout(entry.timer);
      entry.reject(new RpcError("unavailable", message));
    }
  }

  function fail(info: ClientClose): void {
    if (closed) return;
    closed = true;
    rejectPending("Connection closed");
    for (const listener of [...closeListeners]) listener(info);
  }

  socket.onopen = () => {
    if (closed) return;
    for (const listener of [...openListeners]) listener();
  };

  socket.onmessage = (event) => {
    if (closed) return;
    lastFrame = clock.now();
    const data = event?.data;

    if (typeof data === "string") {
      let message: unknown;
      try {
        message = JSON.parse(data);
      } catch {
        return;
      }
      if (!message || typeof message !== "object") return;
      const frame = message as Record<string, unknown>;

      if (typeof frame.event === "string") {
        for (const listener of [...eventListeners]) listener(frame.event, frame.data);
        return;
      }

      if (typeof frame.id === "number") {
        const entry = pending.get(frame.id);
        if (!entry) return;
        pending.delete(frame.id);
        clock.clearTimeout(entry.timer);
        if (frame.error && typeof frame.error === "object") {
          const error = frame.error as RpcErrorBody;
          entry.reject(
            new RpcError(
              typeof error.code === "string" ? error.code : "internal",
              typeof error.message === "string" ? error.message : "Request failed",
            ),
          );
        } else {
          entry.resolve(frame.result);
        }
      }
      return;
    }

    if (data && typeof data === "object") {
      const blob = data as { arrayBuffer?: () => Promise<ArrayBuffer> };
      if (
        !(data instanceof ArrayBuffer) &&
        !ArrayBuffer.isView(data) &&
        typeof blob.arrayBuffer === "function"
      ) {
        blob
          .arrayBuffer()
          .then((buffer) => {
            if (closed) return;
            const binary = decodeBinaryFrame(buffer);
            if (binary) {
              for (const listener of [...binaryListeners]) listener(binary.stream, binary.bytes);
            }
          })
          .catch(() => {});
        return;
      }
      const binary = decodeBinaryFrame(data as ArrayBuffer | ArrayBufferView);
      if (binary) {
        for (const listener of [...binaryListeners]) listener(binary.stream, binary.bytes);
      }
    }
  };

  socket.onerror = () => {
    // A close event follows on a WebSocket; requests finish at close or timeout.
  };

  socket.onclose = (event) => {
    fail({ code: event?.code, reason: event?.reason });
  };

  function request<T = unknown>(
    method: string,
    params?: unknown,
    options?: RequestOptions,
  ): Promise<T> {
    if (closed) {
      return Promise.reject(new RpcError("unavailable", "Connection closed"));
    }
    const id = nextId++;
    const timeoutMs = options?.timeoutMs ?? defaultTimeoutMs;
    return new Promise<T>((resolve, reject) => {
      const timer = clock.setTimeout(() => {
        if (!pending.has(id)) return;
        pending.delete(id);
        reject(new RpcError("unavailable", `Request timed out: ${method}`));
      }, timeoutMs);

      pending.set(id, {
        resolve: resolve as (value: unknown) => void,
        reject,
        timer,
      });

      const frame: WireRequest = { id, method, params: params ?? {} };
      try {
        socket.send(JSON.stringify(frame));
      } catch (err) {
        pending.delete(id);
        clock.clearTimeout(timer);
        reject(new RpcError("unavailable", err instanceof Error ? err.message : "Send failed"));
      }
    });
  }

  function close(): void {
    if (closed) return;
    closed = true;
    rejectPending("Connection closed");
    try {
      socket.close();
    } catch {
      // Already closed.
    }
  }

  function addListener<T>(set: Set<T>, listener: T): () => void {
    set.add(listener);
    return () => {
      set.delete(listener);
    };
  }

  return {
    socket,
    request,
    onOpen: (listener) => addListener(openListeners, listener),
    onClose: (listener) => addListener(closeListeners, listener),
    onEvent: (listener) => addListener(eventListeners, listener),
    onBinary: (listener) => addListener(binaryListeners, listener),
    close,
    isClosed: () => closed,
    lastFrameAt: () => lastFrame,
  };
}

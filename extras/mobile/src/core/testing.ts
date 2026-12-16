import type { Clock } from "./clock.ts";
import type {
  ClientClose,
  SocketCloseEvent,
  SocketLike,
  SocketMessageEvent,
} from "./client.ts";
import { RpcError } from "./client.ts";
import type {
  ConnectionHandle,
  ConnectionSnapshot,
  ConnectionStatus,
} from "./connection.ts";
import type {
  EnvironmentInfo,
  State,
  Terminal,
  WireRequest,
} from "./protocol.ts";
import type { Storage } from "./storage.ts";

interface TimerEntry {
  at: number;
  fn: () => void;
}

export interface FakeClock extends Clock {
  advance(ms: number): void;
  pending(): { at: number; delay: number }[];
  nextDelay(): number | null;
}

export function fakeClock(start = 0): FakeClock {
  let now = start;
  let nextId = 1;
  const timers = new Map<number, TimerEntry>();

  const clock: FakeClock = {
    now: () => now,
    setTimeout: (fn, ms) => {
      const id = nextId++;
      timers.set(id, { at: now + Math.max(0, ms), fn });
      return id;
    },
    clearTimeout: (handle) => {
      timers.delete(handle as number);
    },
    advance: (ms) => {
      const target = now + ms;
      for (;;) {
        let nextIdFound: number | null = null;
        let nextEntry: TimerEntry | null = null;
        for (const [id, entry] of timers) {
          if (entry.at > target) continue;
          if (!nextEntry || entry.at < nextEntry.at || (entry.at === nextEntry.at && id < nextIdFound!)) {
            nextIdFound = id;
            nextEntry = entry;
          }
        }
        if (nextIdFound === null || !nextEntry) break;
        timers.delete(nextIdFound);
        now = nextEntry.at;
        nextEntry.fn();
      }
      now = target;
    },
    pending: () =>
      [...timers.values()]
        .map((entry) => ({ at: entry.at, delay: entry.at - now }))
        .sort((a, b) => a.at - b.at),
    nextDelay: () => {
      let best: number | null = null;
      for (const entry of timers.values()) {
        const delay = entry.at - now;
        if (best === null || delay < best) best = delay;
      }
      return best;
    },
  };
  return clock;
}

export type FakeStorage = Storage & { dump(): Record<string, string> };

export function fakeStorage(initial: Record<string, string> = {}): FakeStorage {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key) => (data.has(key) ? data.get(key)! : null),
    setItem: (key, value) => {
      data.set(key, value);
    },
    removeItem: (key) => {
      data.delete(key);
    },
    dump: () => Object.fromEntries(data),
  };
}

export const NO_REPLY = Symbol("no reply");

export class FakeSocket implements SocketLike {
  onopen: (() => void) | null = null;
  onmessage: ((event: SocketMessageEvent) => void) | null = null;
  onclose: ((event: SocketCloseEvent) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  sent: string[] = [];
  closed = false;
  closeCalls = 0;
  onSend: ((request: WireRequest, socket: FakeSocket) => void) | null = null;

  open(): void {
    if (this.closed) return;
    this.onopen?.();
  }

  send(data: string): void {
    if (this.closed) throw new Error("socket closed");
    this.sent.push(data);
    const request = JSON.parse(data) as WireRequest;
    this.onSend?.(request, this);
  }

  close(): void {
    this.closed = true;
    this.closeCalls += 1;
  }

  remoteClose(code?: number, reason?: string): void {
    if (this.closed) return;
    this.closed = true;
    this.onclose?.({ code, reason });
  }

  receive(message: unknown): void {
    const data = typeof message === "string" ? message : JSON.stringify(message);
    this.onmessage?.({ data });
  }

  receiveBinary(stream: number, bytes: Uint8Array): void {
    const frame = new Uint8Array(4 + bytes.length);
    new DataView(frame.buffer).setUint32(0, stream, true);
    frame.set(bytes, 4);
    this.onmessage?.({ data: frame.buffer });
  }

  requests(): WireRequest[] {
    return this.sent.map((entry) => JSON.parse(entry) as WireRequest);
  }
}

export interface BridgeOptions {
  environment?: EnvironmentInfo;
  features?: string[];
  state?: State;
  helloError?: { code: string; message: string };
  handlers?: Record<string, (request: WireRequest, socket: FakeSocket) => unknown>;
}

export function installBridge(socket: FakeSocket, options: BridgeOptions = {}): FakeSocket {
  const environment = options.environment ?? {
    id: "env",
    name: "Mac",
    platform: "darwin",
    version: "1",
  };
  const state = options.state ?? emptyState(environment);
  socket.onSend = (request, current) => {
    if (request.method === "hello") {
      if (options.helloError) {
        current.receive({ id: request.id, error: options.helloError });
      } else {
        current.receive({
          id: request.id,
          result: { environment, features: options.features ?? [] },
        });
      }
      return;
    }
    if (request.method === "state.subscribe") {
      current.receive({ id: request.id, result: state });
      return;
    }
    const handler = options.handlers?.[request.method];
    if (!handler) {
      current.receive({
        id: request.id,
        error: { code: "unsupported", message: `unsupported: ${request.method}` },
      });
      return;
    }
    try {
      const result = handler(request, current);
      if (result !== NO_REPLY) current.receive({ id: request.id, result });
    } catch (err) {
      current.receive({
        id: request.id,
        error: {
          code: err instanceof RpcError ? err.code : "internal",
          message: err instanceof Error ? err.message : String(err),
        },
      });
    }
  };
  return socket;
}

export function emptyState(
  environment: EnvironmentInfo,
  overrides: Partial<State> = {},
): State {
  return {
    at: 1,
    environment,
    spaces: [],
    terminals: [],
    starters: [],
    kanban: { available: false },
    ...overrides,
  };
}

export function makeTerminal(overrides: Partial<Terminal> & { address: string }): Terminal {
  return {
    parent: null,
    space: "s1",
    tab: "tab1",
    name: "",
    title: "",
    cwd: "/tmp",
    startedAt: 0,
    program: "claude",
    template: null,
    status: "idle",
    since: 0,
    cols: 80,
    rows: 24,
    chat: "claude",
    ...overrides,
  };
}

export async function flush(): Promise<void> {
  await new Promise<void>((resolve) => setImmediate(resolve));
}

export interface FakeConnection extends ConnectionHandle {
  setStatus(status: ConnectionStatus): void;
  setState(state: State | null): void;
  setEnvironment(environment: EnvironmentInfo): void;
  setEpoch(epoch: number): void;
  emit(event: string, data?: unknown): void;
  emitBinary(stream: number, bytes: Uint8Array): void;
  requests: { method: string; params: unknown }[];
  setRequestHandler(
    handler: (method: string, params: unknown) => Promise<unknown> | unknown,
  ): void;
}

export interface FakeConnectionOptions {
  status?: ConnectionStatus;
  environment?: EnvironmentInfo;
  state?: State | null;
  epoch?: number;
}

export function createFakeConnection(
  id: string,
  options: FakeConnectionOptions = {},
): FakeConnection {
  let environment = options.environment ?? {
    id,
    name: id,
    platform: "darwin",
    version: "1",
  };
  let snapshot: ConnectionSnapshot = {
    status: options.status ?? "online",
    epoch: options.epoch ?? 1,
    environment,
    features: [],
    state: options.state ?? null,
    seenAt: null,
    error: null,
  };
  const listeners = new Set<() => void>();
  const eventListeners = new Set<(event: string, data: unknown) => void>();
  const binaryListeners = new Set<(stream: number, bytes: Uint8Array) => void>();
  const requests: { method: string; params: unknown }[] = [];
  let requestHandler:
    | ((method: string, params: unknown) => Promise<unknown> | unknown)
    | null = null;

  function update(patch: Partial<ConnectionSnapshot>): void {
    snapshot = { ...snapshot, ...patch };
    for (const listener of [...listeners]) listener();
  }

  const connection: FakeConnection = {
    id,
    requests,
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    request: <T = unknown>(method: string, params?: unknown): Promise<T> => {
      requests.push({ method, params });
      if (!requestHandler) {
        return Promise.reject(new RpcError("unsupported", `unsupported: ${method}`));
      }
      try {
        return Promise.resolve(requestHandler(method, params)) as Promise<T>;
      } catch (err) {
        return Promise.reject(err);
      }
    },
    onEvent: (listener) => {
      eventListeners.add(listener);
      return () => {
        eventListeners.delete(listener);
      };
    },
    onBinary: (listener) => {
      binaryListeners.add(listener);
      return () => {
        binaryListeners.delete(listener);
      };
    },
    setStatus: (status) => update({ status }),
    setState: (state) => update({ state }),
    setEnvironment: (next) => {
      environment = next;
      update({ environment: next });
    },
    setEpoch: (epoch) => update({ epoch }),
    emit: (event, data) => {
      for (const listener of [...eventListeners]) listener(event, data);
    },
    emitBinary: (stream, bytes) => {
      for (const listener of [...binaryListeners]) listener(stream, bytes);
    },
    setRequestHandler: (handler) => {
      requestHandler = handler;
    },
  };
  return connection;
}

export type { ClientClose };

import { RpcError } from "./client.ts";
import { AGENT_REQUEST_TIMEOUT_MS } from "./connection.ts";
import type { ConnectionHandle } from "./connection.ts";
import { systemClock } from "./clock.ts";
import type { Clock } from "./clock.ts";
import type { Storage } from "./storage.ts";

export type OutboxState = "waiting" | "sending" | "failed";

export interface OutboxItem {
  clientId: string;
  environment: string;
  terminal: string;
  text: string;
  files?: string[];
  createdAt: number;
  state: OutboxState;
  error: string | null;
}

export interface OutboxSnapshot {
  items: OutboxItem[];
}

export interface OutboxSender {
  readonly id: string;
  request<T = unknown>(
    method: string,
    params?: unknown,
    options?: { timeoutMs?: number },
  ): Promise<T>;
}

export interface OutboxOptions {
  storage: Storage;
  clock?: Clock;
  random?: () => number;
  connections?: ConnectionHandle[];
}

export interface EnqueueInput {
  environment: string;
  terminal: string;
  text: string;
  files?: string[];
}

export interface OutboxStore {
  getSnapshot(): OutboxSnapshot;
  subscribe(listener: () => void): () => void;
  enqueue(input: EnqueueInput): OutboxItem;
  retry(clientId: string): void;
  remove(clientId: string): void;
  flush(connection: OutboxSender): Promise<void>;
  setConnections(connections: ConnectionHandle[]): void;
  dispose(): void;
}

const STORAGE_KEY = "mc.outbox";
const BASE_BACKOFF_MS = 250;
const MAX_BACKOFF_MS = 30_000;

function isItem(value: unknown): value is Partial<OutboxItem> & Record<string, unknown> {
  if (!value || typeof value !== "object") return false;
  const item = value as Record<string, unknown>;
  return (
    typeof item.clientId === "string" &&
    typeof item.environment === "string" &&
    typeof item.terminal === "string" &&
    typeof item.text === "string" &&
    typeof item.createdAt === "number"
  );
}

function errorCode(err: unknown): string | null {
  if (err instanceof RpcError) return err.code;
  if (err && typeof err === "object" && typeof (err as { code?: unknown }).code === "string") {
    return (err as { code: string }).code;
  }
  return null;
}

function isRetryable(err: unknown): boolean {
  const code = errorCode(err);
  if (code === null) return true;
  return code === "unavailable" || code === "internal";
}

function messageOf(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === "string") return err;
  return "Send failed";
}

const agentKey = (environment: string, terminal: string) => `${environment}\u0000${terminal}`;

export function createOutbox(options: OutboxOptions): OutboxStore {
  const { storage } = options;
  const clock = options.clock ?? systemClock;
  const random = options.random ?? Math.random;

  function load(): OutboxItem[] {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return [];
    try {
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      const out: OutboxItem[] = [];
      for (const entry of parsed) {
        if (!isItem(entry)) continue;
        const state: OutboxState =
          entry.state === "failed" || entry.state === "sending" || entry.state === "waiting"
            ? entry.state
            : "waiting";
        out.push({
          clientId: entry.clientId as string,
          environment: entry.environment as string,
          terminal: entry.terminal as string,
          text: entry.text as string,
          ...(Array.isArray(entry.files)
            ? { files: entry.files.filter((file): file is string => typeof file === "string") }
            : {}),
          createdAt: entry.createdAt as number,
          state: state === "sending" ? "waiting" : state,
          error: typeof entry.error === "string" ? entry.error : null,
        });
      }
      return out;
    } catch {
      return [];
    }
  }

  let items = load();
  let seq = 0;
  let disposed = false;
  let connections: ConnectionHandle[] = options.connections ?? [];
  const connectionById = new Map<string, ConnectionHandle>();
  const unsubscribers = new Map<ConnectionHandle, () => void>();
  const lastStatus = new Map<ConnectionHandle, string>();
  const lastEpoch = new Map<ConnectionHandle, number>();
  const listeners = new Set<() => void>();
  const activeFlushes = new Map<string, Promise<void>>();
  const failuresByAgent = new Map<string, number>();
  const backoffTimers = new Map<string, unknown>();
  let snapshot: OutboxSnapshot = { items: items.slice() };

  function save(): void {
    storage.setItem(STORAGE_KEY, JSON.stringify(items));
  }

  function publish(): void {
    snapshot = { items: items.slice() };
    for (const listener of [...listeners]) listener();
  }

  function newClientId(): string {
    let id: string;
    do {
      const rand = Math.floor(random() * 0x100000000).toString(36);
      id = `m_${clock.now().toString(36)}_${rand}_${++seq}`;
    } while (items.some((item) => item.clientId === id));
    return id;
  }

  function updateItem(clientId: string, patch: Partial<OutboxItem>): void {
    items = items.map((entry) =>
      entry.clientId === clientId ? { ...entry, ...patch } : entry,
    );
    save();
    publish();
  }

  function deleteItem(clientId: string): void {
    const before = items.length;
    items = items.filter((item) => item.clientId !== clientId);
    if (items.length === before) return;
    save();
    publish();
  }

  function clearAgentBackoff(key: string): void {
    const timer = backoffTimers.get(key);
    if (timer !== undefined) {
      clock.clearTimeout(timer);
      backoffTimers.delete(key);
    }
  }

  function resetAgentBackoff(key: string): void {
    clearAgentBackoff(key);
    failuresByAgent.delete(key);
  }

  function resetEnvironmentBackoff(environment: string): void {
    const prefix = `${environment}\u0000`;
    for (const key of [...failuresByAgent.keys()]) {
      if (key.startsWith(prefix)) failuresByAgent.delete(key);
    }
    for (const key of [...backoffTimers.keys()]) {
      if (key.startsWith(prefix)) clearAgentBackoff(key);
    }
  }

  function backoffDelay(failures: number): number {
    const step = Math.max(0, failures - 1);
    const base = Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * 2 ** step);
    const jittered = base * (0.75 + 0.5 * random());
    return Math.max(1, Math.min(MAX_BACKOFF_MS, Math.round(jittered)));
  }

  function scheduleAgentRetry(environment: string, terminal: string): void {
    if (disposed) return;
    const key = agentKey(environment, terminal);
    failuresByAgent.set(key, (failuresByAgent.get(key) ?? 0) + 1);
    const delay = backoffDelay(failuresByAgent.get(key)!);
    clearAgentBackoff(key);
    const timer = clock.setTimeout(() => {
      backoffTimers.delete(key);
      if (disposed) return;
      const connection = connectionById.get(environment);
      if (!connection || connection.getSnapshot().status !== "online") return;
      void flushAgent(connection, terminal).catch(() => {});
    }, delay);
    backoffTimers.set(key, timer);
  }

  async function runAgent(
    connection: OutboxSender,
    terminal: string,
  ): Promise<void> {
    for (;;) {
      if (disposed) return;
      const item = items.find(
        (entry) => entry.environment === connection.id && entry.terminal === terminal,
      );
      if (!item) return;
      if (item.state === "failed" || item.state === "sending") return;

      updateItem(item.clientId, { state: "sending", error: null });
      const params: Record<string, unknown> = {
        terminal: item.terminal,
        text: item.text,
        clientId: item.clientId,
      };
      if (item.files !== undefined) params.files = item.files;
      try {
        await connection.request("agent.send", params, {
          timeoutMs: AGENT_REQUEST_TIMEOUT_MS,
        });
      } catch (err) {
        if (disposed) return;
        const message = messageOf(err);
        if (isRetryable(err)) {
          updateItem(item.clientId, { state: "waiting", error: message });
          scheduleAgentRetry(connection.id, terminal);
          return;
        }
        updateItem(item.clientId, { state: "failed", error: message });
        return;
      }
      resetAgentBackoff(agentKey(connection.id, terminal));
      deleteItem(item.clientId);
    }
  }

  function flushAgent(connection: OutboxSender, terminal: string): Promise<void> {
    const key = agentKey(connection.id, terminal);
    const existing = activeFlushes.get(key);
    if (existing) return existing;
    const next = runAgent(connection, terminal);
    activeFlushes.set(key, next);
    next
      .finally(() => {
        if (activeFlushes.get(key) === next) activeFlushes.delete(key);
      })
      .catch(() => {});
    return next;
  }

  function flush(connection: OutboxSender): Promise<void> {
    resetEnvironmentBackoff(connection.id);
    const terminals = [
      ...new Set(
        items
          .filter((item) => item.environment === connection.id)
          .map((item) => item.terminal),
      ),
    ];
    return Promise.all(terminals.map((terminal) => flushAgent(connection, terminal))).then(
      () => undefined,
    );
  }

  function kickAgent(environment: string, terminal: string, force = false): void {
    if (disposed) return;
    const connection = connectionById.get(environment);
    if (!connection || connection.getSnapshot().status !== "online") return;
    const key = agentKey(environment, terminal);
    if (force) resetAgentBackoff(key);
    else if (backoffTimers.has(key)) return;
    const active = activeFlushes.get(key);
    if (active) {
      void active.then(() => {
        if (disposed || backoffTimers.has(key)) return;
        if (!items.some((item) => item.environment === environment && item.terminal === terminal)) {
          return;
        }
        const current = connectionById.get(environment);
        if (current && current.getSnapshot().status === "online") {
          void flushAgent(current, terminal).catch(() => {});
        }
      });
      return;
    }
    void flushAgent(connection, terminal).catch(() => {});
  }

  function enqueue(input: EnqueueInput): OutboxItem {
    const item: OutboxItem = {
      clientId: newClientId(),
      environment: input.environment,
      terminal: input.terminal,
      text: input.text,
      ...(input.files !== undefined ? { files: [...input.files] } : {}),
      createdAt: clock.now(),
      state: "waiting",
      error: null,
    };
    items = [...items, item];
    try {
      save();
    } catch (err) {
      items = items.filter((entry) => entry.clientId !== item.clientId);
      throw err;
    }
    publish();
    kickAgent(item.environment, item.terminal);
    return item;
  }

  function retry(clientId: string): void {
    const item = items.find((entry) => entry.clientId === clientId);
    if (!item) return;
    updateItem(clientId, { state: "waiting", error: null });
    resetAgentBackoff(agentKey(item.environment, item.terminal));
    kickAgent(item.environment, item.terminal, true);
  }

  function remove(clientId: string): void {
    const item = items.find((entry) => entry.clientId === clientId);
    if (!item) return;
    deleteItem(clientId);
    resetAgentBackoff(agentKey(item.environment, item.terminal));
    kickAgent(item.environment, item.terminal, true);
  }

  function wire(connection: ConnectionHandle): void {
    const initial = connection.getSnapshot();
    lastStatus.set(connection, initial.status);
    lastEpoch.set(connection, initial.epoch);
    connectionById.set(connection.id, connection);
    const unsubscribe = connection.subscribe(() => {
      if (disposed) return;
      const state = connection.getSnapshot();
      const previousStatus = lastStatus.get(connection) ?? "offline";
      const previousEpoch = lastEpoch.get(connection) ?? 0;
      lastStatus.set(connection, state.status);
      lastEpoch.set(connection, state.epoch);
      if (
        state.status === "online" &&
        (previousStatus !== "online" || state.epoch !== previousEpoch)
      ) {
        resetEnvironmentBackoff(connection.id);
        void flush(connection).catch(() => {});
      }
    });
    unsubscribers.set(connection, unsubscribe);
    if (initial.status === "online") {
      Promise.resolve()
        .then(() => {
          if (disposed) return;
          if (connection.getSnapshot().status !== "online") return;
          return flush(connection);
        })
        .catch(() => {});
    }
  }

  function unwireAll(): void {
    for (const unsubscribe of unsubscribers.values()) unsubscribe();
    unsubscribers.clear();
    connectionById.clear();
  }

  function wireAll(): void {
    for (const connection of connections) wire(connection);
  }

  wireAll();

  return {
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    enqueue,
    retry,
    remove,
    flush,
    setConnections: (next) => {
      unwireAll();
      connections = next;
      wireAll();
    },
    dispose: () => {
      disposed = true;
      unwireAll();
      for (const timer of backoffTimers.values()) clock.clearTimeout(timer);
      backoffTimers.clear();
      listeners.clear();
    },
  };
}

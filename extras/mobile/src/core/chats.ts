import { RpcError } from "./client.ts";
import type { ConnectionHandle } from "./connection.ts";
import { terminalKey } from "./protocol.ts";
import type {
  ChatItem,
  ChatOlderResult,
  ChatOpenResult,
  ChatSource,
} from "./protocol.ts";

export type ChatSyncStatus = "loading" | "open" | "waiting" | "error";

export interface ChatView {
  key: string;
  environment: string;
  terminal: string;
  chat: string | null;
  items: ChatItem[];
  more: boolean;
  source: ChatSource | null;
  status: ChatSyncStatus;
  error: string | null;
}

export interface ChatsSnapshot {
  chats: Record<string, ChatView>;
}

export interface ChatOpenOptions {
  limit?: number;
}

export interface ChatOlderOptions {
  before?: string;
  limit?: number;
}

export interface ChatsStore {
  getSnapshot(): ChatsSnapshot;
  subscribe(listener: () => void): () => void;
  open(environment: string, terminal: string, options?: ChatOpenOptions): Promise<ChatView>;
  loadOlder(key: string, options?: ChatOlderOptions): Promise<ChatOlderResult>;
  loadItem(key: string, id: string): Promise<ChatItem>;
  close(key: string): Promise<void>;
  setConnections(connections: ConnectionHandle[]): void;
  dispose(): void;
}

interface ChatRecord {
  key: string;
  environment: string;
  terminal: string;
  chat: string | null;
  items: ChatItem[];
  more: boolean;
  source: ChatSource | null;
  status: ChatSyncStatus;
  error: string | null;
  waitKey: string | null;
  limit?: number;
  opening: Promise<ChatView> | null;
}

function mergeAppendById(existing: ChatItem[], incoming: ChatItem[]): ChatItem[] {
  const result = existing.slice();
  const index = new Map<string, number>();
  result.forEach((item, i) => index.set(item.id, i));
  for (const item of incoming) {
    const at = index.get(item.id);
    if (at !== undefined) {
      result[at] = item;
    } else {
      index.set(item.id, result.length);
      result.push(item);
    }
  }
  return result;
}

function prependById(existing: ChatItem[], incoming: ChatItem[]): ChatItem[] {
  const result = existing.slice();
  const index = new Map<string, number>();
  result.forEach((item, i) => index.set(item.id, i));
  const before: ChatItem[] = [];
  for (const item of incoming) {
    const at = index.get(item.id);
    if (at !== undefined) {
      result[at] = item;
    } else {
      const seen = before.findIndex((entry) => entry.id === item.id);
      if (seen >= 0) before[seen] = item;
      else before.push(item);
    }
  }
  return [...before, ...result];
}

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function errorCodeOf(err: unknown): string | null {
  if (err instanceof RpcError) return err.code;
  if (err && typeof err === "object" && typeof (err as { code?: unknown }).code === "string") {
    return (err as { code: string }).code;
  }
  return null;
}

function sourceOf(value: unknown): ChatSource | null {
  if (!value || typeof value !== "object") return null;
  const source = value as { program?: unknown; sessionId?: unknown };
  return {
    program: typeof source.program === "string" ? source.program : null,
    sessionId: typeof source.sessionId === "string" ? source.sessionId : null,
  };
}

const chatMapKey = (environment: string, chat: string) => `${environment}\u0000${chat}`;

export function createChats(initialConnections: ConnectionHandle[] = []): ChatsStore {
  let connections = initialConnections;
  const connectionById = new Map<string, ConnectionHandle>();
  const lastEpoch = new Map<string, number>();
  const unsubscribers = new Map<ConnectionHandle, (() => void)[]>();
  const listeners = new Set<() => void>();

  const records = new Map<string, ChatRecord>();
  const byChat = new Map<string, string>();
  let snapshot: ChatsSnapshot = { chats: {} };

  function viewOf(record: ChatRecord): ChatView {
    return {
      key: record.key,
      environment: record.environment,
      terminal: record.terminal,
      chat: record.chat,
      items: record.items,
      more: record.more,
      source: record.source,
      status: record.status,
      error: record.error,
    };
  }

  function publish(): void {
    const chats: Record<string, ChatView> = {};
    for (const record of records.values()) chats[record.key] = viewOf(record);
    snapshot = { chats };
    for (const listener of [...listeners]) listener();
  }

  function terminalSignature(
    connection: ConnectionHandle,
    terminal: string,
  ): string | null {
    const terminals = connection.getSnapshot().state?.terminals;
    if (!terminals) return null;
    const found = terminals.find((entry) => entry.address === terminal);
    if (!found) return null;
    return `${found.status ?? ""}\u0000${found.program ?? ""}\u0000${found.since ?? ""}`;
  }

  function requestOpen(
    record: ChatRecord,
    connection: ConnectionHandle,
    reopen: boolean,
  ): Promise<ChatView> {
    const params: Record<string, unknown> = { terminal: record.terminal };
    if (record.limit !== undefined) params.limit = record.limit;
    return connection.request<ChatOpenResult>("chat.open", params).then(
      (result) => {
        const previousChat = record.chat;
        if (result && typeof result.chat === "string") {
          record.chat = result.chat;
          if (previousChat && previousChat !== result.chat) {
            byChat.delete(chatMapKey(record.environment, previousChat));
          }
          byChat.set(chatMapKey(record.environment, result.chat), record.key);
        }
        const incoming = Array.isArray(result?.items) ? result.items : [];
        if (reopen && incoming.length > 0 && record.items.length > 0) {
          const known = new Set(record.items.map((entry) => entry.id));
          const overlaps = incoming.some((entry) => known.has(entry.id));
          if (overlaps) {
            record.items = mergeAppendById(record.items, incoming);
          } else {
            record.items = incoming.slice();
            record.more = Boolean(result?.more);
          }
        } else if (incoming.length > 0) {
          record.items = mergeAppendById(record.items, incoming);
          record.more = Boolean(result?.more);
        } else if (record.items.length === 0) {
          record.more = Boolean(result?.more);
        }
        const source = sourceOf(result?.source);
        if (source) record.source = source;
        record.status = "open";
        record.error = null;
        record.waitKey = null;
        publish();
        return viewOf(record);
      },
      (err) => {
        if (errorCodeOf(err) === "not_found") {
          record.status = "waiting";
          record.error = null;
          record.waitKey = terminalSignature(connection, record.terminal);
          publish();
          return viewOf(record);
        }
        record.status = "error";
        record.error = messageOf(err);
        publish();
        throw err;
      },
    );
  }

  function startOpen(
    record: ChatRecord,
    connection: ConnectionHandle,
    reopen: boolean,
  ): Promise<ChatView> {
    if (record.opening) return record.opening;
    const task = requestOpen(record, connection, reopen);
    record.opening = task;
    task
      .finally(() => {
        if (record.opening === task) record.opening = null;
      })
      .catch(() => {});
    return task;
  }

  function open(
    environment: string,
    terminal: string,
    options?: ChatOpenOptions,
  ): Promise<ChatView> {
    const key = terminalKey(environment, terminal);
    let record = records.get(key);
    if (!record) {
      record = {
        key,
        environment,
        terminal,
        chat: null,
        items: [],
        more: false,
        source: null,
        status: "loading",
        error: null,
        waitKey: null,
        limit: options?.limit,
        opening: null,
      };
      records.set(key, record);
      publish();
    }
    if (options?.limit !== undefined) record.limit = options.limit;
    if (record.opening) return record.opening;

    const connection = connectionById.get(environment);
    if (!connection) {
      record.status = "error";
      record.error = `Unknown environment: ${environment}`;
      publish();
      return Promise.reject(new RpcError("not_found", record.error));
    }

    record.status = record.chat ? record.status : "loading";
    record.error = null;
    publish();
    return startOpen(record, connection, record.chat !== null);
  }

  function loadOlder(key: string, options?: ChatOlderOptions): Promise<ChatOlderResult> {
    const record = records.get(key);
    if (!record || !record.chat) {
      return Promise.reject(new RpcError("not_found", "Chat is not open"));
    }
    const connection = connectionById.get(record.environment);
    if (!connection) {
      return Promise.reject(new RpcError("not_found", "Unknown environment"));
    }
    const before = options?.before ?? record.items[0]?.id;
    if (!before) {
      record.more = false;
      publish();
      return Promise.resolve({ items: [], more: false });
    }
    const params: Record<string, unknown> = { chat: record.chat, before };
    if (options?.limit !== undefined) params.limit = options.limit;
    return connection.request<ChatOlderResult>("chat.older", params).then((result) => {
      const items = Array.isArray(result?.items) ? result.items : [];
      record.items = prependById(record.items, items);
      record.more = Boolean(result?.more);
      publish();
      return { items, more: record.more };
    });
  }

  function loadItem(key: string, id: string): Promise<ChatItem> {
    const record = records.get(key);
    if (!record || !record.chat) {
      return Promise.reject(new RpcError("not_found", "Chat is not open"));
    }
    const connection = connectionById.get(record.environment);
    if (!connection) {
      return Promise.reject(new RpcError("not_found", "Unknown environment"));
    }
    const chat = record.chat;
    return connection.request<ChatItem>("chat.item", { chat, id }).then((item) => {
      if (item && typeof item.id === "string") {
        record.items = mergeAppendById(record.items, [item]);
        publish();
      }
      return item;
    });
  }

  async function close(key: string): Promise<void> {
    const record = records.get(key);
    if (!record) return;
    const chat = record.chat;
    const environment = record.environment;
    records.delete(key);
    if (chat) {
      byChat.delete(chatMapKey(environment, chat));
    }
    publish();
    if (!chat) return;
    const connection = connectionById.get(environment);
    if (!connection) return;
    try {
      await connection.request("chat.close", { chat });
    } catch {
      // The local chat is already closed.
    }
  }

  function handleEvent(environment: string, event: string, data: unknown): void {
    if (event !== "chat" || !data || typeof data !== "object") return;
    const payload = data as { chat?: unknown; items?: unknown };
    if (typeof payload.chat !== "string" || !Array.isArray(payload.items)) return;
    const key = byChat.get(chatMapKey(environment, payload.chat));
    if (!key) return;
    const record = records.get(key);
    if (!record) return;
    record.items = mergeAppendById(record.items, payload.items as ChatItem[]);
    publish();
  }

  function reopenEnvironment(connection: ConnectionHandle): void {
    for (const record of records.values()) {
      if (record.environment !== connection.id) continue;
      if (record.opening) continue;
      void startOpen(record, connection, record.chat !== null).catch(() => {});
    }
  }

  function checkWaiting(connection: ConnectionHandle): void {
    for (const record of records.values()) {
      if (record.environment !== connection.id || record.status !== "waiting") continue;
      if (record.opening) continue;
      const signature = terminalSignature(connection, record.terminal);
      if (signature === null || signature === record.waitKey) continue;
      record.waitKey = signature;
      void startOpen(record, connection, record.chat !== null).catch(() => {});
    }
  }

  function wire(connection: ConnectionHandle): void {
    connectionById.set(connection.id, connection);
    lastEpoch.set(connection.id, connection.getSnapshot().epoch);
    const unsubState = connection.subscribe(() => {
      if (recordIsDisposed()) return;
      const state = connection.getSnapshot();
      const previous = lastEpoch.get(connection.id) ?? 0;
      if (state.epoch !== previous) {
        lastEpoch.set(connection.id, state.epoch);
        if (state.status === "online") reopenEnvironment(connection);
      }
      checkWaiting(connection);
    });
    const unsubEvent = connection.onEvent((event, data) =>
      handleEvent(connection.id, event, data),
    );
    unsubscribers.set(connection, [unsubState, unsubEvent]);
  }

  let disposed = false;
  function recordIsDisposed(): boolean {
    return disposed;
  }

  function unwireAll(): void {
    for (const unsubs of unsubscribers.values()) {
      for (const unsubscribe of unsubs) unsubscribe();
    }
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
    open,
    loadOlder,
    loadItem,
    close,
    setConnections: (next) => {
      unwireAll();
      connections = next;
      wireAll();
      publish();
    },
    dispose: () => {
      disposed = true;
      unwireAll();
      listeners.clear();
    },
  };
}

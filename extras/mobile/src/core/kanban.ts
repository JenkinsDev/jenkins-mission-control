import { RpcError } from "./client.ts";
import type { ConnectionHandle } from "./connection.ts";
import type { KanbanResponse } from "./protocol.ts";

export interface KanbanSnapshot {
  available: boolean;
  environment: { id: string; name: string } | null;
  rev: number | null;
  epoch: number | null;
}

export interface KanbanStore {
  getSnapshot(): KanbanSnapshot;
  subscribe(listener: () => void): () => void;
  request(method: string, path: string, body?: unknown): Promise<KanbanResponse>;
  setConnections(connections: ConnectionHandle[]): void;
  dispose(): void;
}

export function createKanban(initialConnections: ConnectionHandle[] = []): KanbanStore {
  let connections = initialConnections;
  const listeners = new Set<() => void>();
  const unsubscribers = new Map<ConnectionHandle, (() => void)[]>();
  let rev: number | null = null;

  function knownBoard(): { connection: ConnectionHandle; online: boolean } | null {
    let known: ConnectionHandle | null = null;
    for (const connection of connections) {
      const snapshot = connection.getSnapshot();
      if (snapshot.state?.kanban?.available !== true) continue;
      if (snapshot.status === "online") return { connection, online: true };
      if (!known) known = connection;
    }
    return known ? { connection: known, online: false } : null;
  }

  function compute(): KanbanSnapshot {
    const board = knownBoard();
    if (!board) return { available: false, environment: null, rev, epoch: null };
    const snapshot = board.connection.getSnapshot();
    return {
      available: board.online,
      environment: {
        id: board.connection.id,
        name:
          snapshot.environment?.name ??
          snapshot.state?.environment?.name ??
          board.connection.id,
      },
      rev,
      epoch: snapshot.epoch,
    };
  }

  let snapshot: KanbanSnapshot = compute();

  function same(a: KanbanSnapshot, b: KanbanSnapshot): boolean {
    return (
      a.available === b.available &&
      a.rev === b.rev &&
      a.epoch === b.epoch &&
      a.environment?.id === b.environment?.id &&
      a.environment?.name === b.environment?.name
    );
  }

  function publish(): void {
    const next = compute();
    if (same(snapshot, next)) return;
    snapshot = next;
    for (const listener of [...listeners]) listener();
  }

  function wire(connection: ConnectionHandle): void {
    const unsubState = connection.subscribe(publish);
    const unsubEvent = connection.onEvent((event, data) => {
      if (event !== "kanban" || !data || typeof data !== "object") return;
      const value = (data as { rev?: unknown }).rev;
      if (typeof value !== "number" || !Number.isFinite(value)) return;
      if (value === rev) return;
      rev = value;
      publish();
    });
    unsubscribers.set(connection, [unsubState, unsubEvent]);
  }

  function unwireAll(): void {
    for (const unsubs of unsubscribers.values()) {
      for (const unsubscribe of unsubs) unsubscribe();
    }
    unsubscribers.clear();
  }

  function wireAll(): void {
    for (const connection of connections) wire(connection);
  }

  wireAll();
  snapshot = compute();

  function request(method: string, path: string, body?: unknown): Promise<KanbanResponse> {
    const board = knownBoard();
    if (!board || !board.online) {
      return Promise.reject(new RpcError("unavailable", "Kanban board is unavailable"));
    }
    const params: Record<string, unknown> = { method, path };
    if (body !== undefined) params.body = body;
    return board.connection.request<KanbanResponse>("kanban.request", params);
  }

  return {
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    request,
    setConnections: (next) => {
      unwireAll();
      connections = next;
      wireAll();
      publish();
    },
    dispose: () => {
      unwireAll();
      listeners.clear();
    },
  };
}

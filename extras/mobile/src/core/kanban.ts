import { RpcError } from "./client.ts";
import type { ConnectionHandle } from "./connection.ts";
import type { KanbanResponse } from "./protocol.ts";

export interface KanbanSnapshot {
  available: boolean;
  environment: { id: string; name: string } | null;
  rev: number | null;
  epoch: number | null;
  // Every machine whose bridge has a kanban server, online or not, in connection order.
  boards: KanbanBoardMachine[];
}

export interface KanbanBoardMachine {
  id: string;
  name: string;
  online: boolean;
  rev: number | null;
}

export interface KanbanStore {
  getSnapshot(): KanbanSnapshot;
  subscribe(listener: () => void): () => void;
  request(method: string, path: string, body?: unknown): Promise<KanbanResponse>;
  // The same call, sent to one named machine's kanban server.
  requestOn(environmentId: string, method: string, path: string, body?: unknown): Promise<KanbanResponse>;
  setConnections(connections: ConnectionHandle[]): void;
  dispose(): void;
}

export function createKanban(initialConnections: ConnectionHandle[] = []): KanbanStore {
  let connections = initialConnections;
  const listeners = new Set<() => void>();
  const unsubscribers = new Map<ConnectionHandle, (() => void)[]>();
  let rev: number | null = null;
  const revs = new Map<string, number>();

  function nameOf(connection: ConnectionHandle): string {
    const snapshot = connection.getSnapshot();
    return snapshot.environment?.name ?? snapshot.state?.environment?.name ?? connection.id;
  }

  function boards(): KanbanBoardMachine[] {
    return connections
      .filter((connection) => connection.getSnapshot().state?.kanban?.available === true)
      .map((connection) => ({
        id: connection.id,
        name: nameOf(connection),
        online: connection.getSnapshot().status === "online",
        rev: revs.get(connection.id) ?? null,
      }));
  }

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
    if (!board) return { available: false, environment: null, rev, epoch: null, boards: boards() };
    const snapshot = board.connection.getSnapshot();
    return {
      available: board.online,
      environment: { id: board.connection.id, name: nameOf(board.connection) },
      rev,
      epoch: snapshot.epoch,
      boards: boards(),
    };
  }

  let snapshot: KanbanSnapshot = compute();

  function same(a: KanbanSnapshot, b: KanbanSnapshot): boolean {
    return (
      a.available === b.available &&
      a.rev === b.rev &&
      a.epoch === b.epoch &&
      a.environment?.id === b.environment?.id &&
      a.environment?.name === b.environment?.name &&
      a.boards.length === b.boards.length &&
      a.boards.every(
        (x, i) =>
          x.id === b.boards[i].id &&
          x.name === b.boards[i].name &&
          x.online === b.boards[i].online &&
          x.rev === b.boards[i].rev,
      )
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
      const before = revs.get(connection.id);
      revs.set(connection.id, value);
      if (value === rev) {
        if (before !== value) publish();
        return;
      }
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

  function requestOn(
    environmentId: string,
    method: string,
    path: string,
    body?: unknown,
  ): Promise<KanbanResponse> {
    const connection = connections.find((c) => c.id === environmentId);
    const snapshot = connection?.getSnapshot();
    if (!connection || snapshot?.state?.kanban?.available !== true || snapshot.status !== "online") {
      return Promise.reject(new RpcError("unavailable", "Kanban board is unavailable"));
    }
    const params: Record<string, unknown> = { method, path };
    if (body !== undefined) params.body = body;
    return connection.request<KanbanResponse>("kanban.request", params);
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
    requestOn,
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

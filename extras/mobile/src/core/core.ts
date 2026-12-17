import type { SocketFactory } from "./client.ts";
import { createCallouts } from "./callouts.ts";
import type { CalloutsStore } from "./callouts.ts";
import { createChats } from "./chats.ts";
import type { ChatsStore } from "./chats.ts";
import { systemClock } from "./clock.ts";
import type { Clock } from "./clock.ts";
import { clearConnectionState, createConnection } from "./connection.ts";
import type { Connection } from "./connection.ts";
import { createEnvironments } from "./environments.ts";
import type { EnvironmentRecord, EnvironmentsStore } from "./environments.ts";
import { createInbox } from "./inbox.ts";
import type { InboxStore } from "./inbox.ts";
import { createKanban } from "./kanban.ts";
import type { KanbanStore } from "./kanban.ts";
import { createOutbox } from "./outbox.ts";
import type { OutboxStore } from "./outbox.ts";
import { pair as pairMachine, parsePairLink } from "./pairing.ts";
import type { FetchLike, PairLink } from "./pairing.ts";
import type { Storage } from "./storage.ts";
import { openTerminal } from "./terminals.ts";
import type { OpenTerminalOptions, TerminalHandle } from "./terminals.ts";
import { createUsage } from "./usage.ts";
import type { UsageStore } from "./usage.ts";

export interface CoreOptions {
  storage: Storage;
  secrets: Storage;
  socketFactory: SocketFactory;
  fetch: FetchLike;
  clock?: Clock;
  random?: () => number;
  app?: string;
  requestTimeoutMs?: number;
}

export type CorePairInput =
  | { link: string; device: string }
  | { url: string; code: string; device: string };

export interface CorePairing {
  parseLink(text: string): PairLink;
  pair(input: CorePairInput): Promise<{ environment: EnvironmentRecord; token: string }>;
}

export interface Core {
  readonly environments: EnvironmentsStore;
  readonly inbox: InboxStore;
  readonly outbox: OutboxStore;
  readonly chats: ChatsStore;
  readonly usage: UsageStore;
  readonly kanban: KanbanStore;
  readonly callouts: CalloutsStore;
  readonly pairing: CorePairing;
  connection(id: string): Connection | null;
  openTerminal(environmentId: string, options: OpenTerminalOptions): TerminalHandle;
  resume(): void;
  dispose(): void;
}

export function createCore(options: CoreOptions): Core {
  const clock = options.clock ?? systemClock;
  const random = options.random ?? Math.random;

  const environments = createEnvironments({
    storage: options.storage,
    secrets: options.secrets,
    clock,
    random,
  });

  const connections = new Map<string, Connection>();
  const tokens = new Map<string, string>();
  let connectionList: Connection[] = [];
  let disposed = false;

  function createFor(record: EnvironmentRecord): Connection {
    const token = environments.token(record.id) ?? "";
    tokens.set(record.id, token);
    return createConnection({
      environment: { id: record.id, name: record.name, url: record.url },
      token,
      socketFactory: options.socketFactory,
      clock,
      random,
      app: options.app,
      requestTimeoutMs: options.requestTimeoutMs,
      storage: options.storage,
    });
  }

  for (const record of environments.list()) {
    connections.set(record.id, createFor(record));
    const connection = connections.get(record.id);
    if (connection) connectionList.push(connection);
  }
  connectionList = environments
    .list()
    .map((record) => connections.get(record.id))
    .filter((connection): connection is Connection => Boolean(connection));

  const inbox = createInbox(connectionList);
  const outbox = createOutbox({
    storage: options.storage,
    clock,
    random,
    connections: connectionList,
  });
  const chats = createChats(connectionList);
  const usage = createUsage(connectionList);
  const kanban = createKanban(connectionList);
  const callouts = createCallouts(kanban);

  function syncConnections(): void {
    if (disposed) return;
    const records = environments.list();
    const ids = new Set(records.map((record) => record.id));
    let changed = false;

    for (const [id, connection] of [...connections]) {
      if (ids.has(id)) continue;
      connection.dispose();
      connections.delete(id);
      tokens.delete(id);
      clearConnectionState(options.storage, id);
      changed = true;
    }

    for (const record of records) {
      const existing = connections.get(record.id);
      if (!existing) {
        connections.set(record.id, createFor(record));
        changed = true;
        continue;
      }
      if (existing.url !== record.url) {
        existing.dispose();
        connections.set(record.id, createFor(record));
        changed = true;
        continue;
      }
      const token = environments.token(record.id) ?? "";
      if (tokens.get(record.id) !== token) {
        existing.setToken(token);
        tokens.set(record.id, token);
      }
      existing.setName(record.name);
    }

    if (changed) {
      connectionList = records
        .map((record) => connections.get(record.id))
        .filter((connection): connection is Connection => Boolean(connection));
      inbox.setConnections(connectionList);
      outbox.setConnections(connectionList);
      chats.setConnections(connectionList);
      usage.setConnections(connectionList);
      kanban.setConnections(connectionList);
    }
  }

  const unsubscribeEnvironments = environments.subscribe(syncConnections);

  const pairing: CorePairing = {
    parseLink: parsePairLink,
    async pair(input) {
      let url: string;
      let code: string;
      if ("link" in input) {
        const link = parsePairLink(input.link);
        url = link.url;
        code = link.code;
      } else {
        url = input.url;
        code = input.code;
      }
      const result = await pairMachine({
        url,
        code,
        device: input.device,
        fetch: options.fetch,
      });
      const record = environments.add({
        id: result.environment.id,
        name: result.environment.name,
        url,
        token: result.token,
      });
      return { environment: record, token: result.token };
    },
  };

  function connection(id: string): Connection | null {
    return connections.get(id) ?? null;
  }

  function openTerminalFor(
    environmentId: string,
    terminalOptions: OpenTerminalOptions,
  ): TerminalHandle {
    const target = connections.get(environmentId);
    if (!target) throw new Error(`Unknown environment: ${environmentId}`);
    return openTerminal(target, terminalOptions);
  }

  function resume(): void {
    for (const connection of connectionList) connection.resume();
  }

  function dispose(): void {
    if (disposed) return;
    disposed = true;
    unsubscribeEnvironments();
    inbox.dispose();
    outbox.dispose();
    chats.dispose();
    usage.dispose();
    callouts.dispose();
    kanban.dispose();
    for (const connection of connections.values()) connection.dispose();
    connections.clear();
    connectionList = [];
  }

  return {
    environments,
    inbox,
    outbox,
    chats,
    usage,
    kanban,
    callouts,
    pairing,
    connection,
    openTerminal: openTerminalFor,
    resume,
    dispose,
  };
}

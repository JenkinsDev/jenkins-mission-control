import type { ConnectionHandle, ConnectionStatus } from "./connection.ts";
import { terminalKey } from "./protocol.ts";
import type { EnvironmentInfo, State, Terminal } from "./protocol.ts";

export type InboxStatus = "blocked" | "stalled" | "done" | "working" | "idle";

export interface InboxSubCard {
  key: string;
  environment: string;
  address: string;
  status: InboxStatus;
  name: string;
  message: string | null;
  tool: string;
  terminal: Terminal;
}

export interface InboxCard {
  key: string;
  environment: string;
  environmentName: string;
  address: string;
  status: InboxStatus;
  terminalStatus: Terminal["status"];
  offline: boolean;
  connection: ConnectionStatus;
  name: string;
  title: string;
  message: string | null;
  spaceId: string | null;
  spaceName: string;
  tabId: string | null;
  tabName: string;
  tool: string;
  since: number | null;
  terminal: Terminal;
  subs: InboxSubCard[];
}

export interface InboxSection {
  key: InboxStatus;
  title: string;
  cards: InboxCard[];
}

export interface InboxMachine {
  id: string;
  name: string;
  status: ConnectionStatus;
  offline: boolean;
  epoch: number;
}

export interface InboxSnapshot {
  sections: InboxSection[];
  machines: InboxMachine[];
}

export interface InboxStore {
  getSnapshot(): InboxSnapshot;
  subscribe(listener: () => void): () => void;
  setConnections(connections: ConnectionHandle[]): void;
  dispose(): void;
}

const RANK: Record<InboxStatus, number> = { blocked: 4, stalled: 3, done: 2, working: 1, idle: 0 };
const SECTIONS: [InboxStatus, string][] = [
  ["blocked", "Needs you"],
  ["done", "Finished"],
  ["working", "Working"],
  ["idle", "Idle"],
  ["stalled", "Stalled"],
];

function normalizeStatus(status: Terminal["status"]): InboxStatus {
  if (status === "error") return "stalled";
  if (status === "blocked") return "blocked";
  if (status === "done") return "done";
  if (status === "working") return "working";
  return "idle";
}

// Helpers report done when they hand back to their lead: idle here, as on the desktop.
function helperStatus(terminal: Terminal): InboxStatus {
  if (terminal.status === "error") return "stalled";
  if (terminal.status === "done") return "idle";
  if (terminal.status === "working" || terminal.status === "blocked") return terminal.status;
  return "idle";
}

function cleanTitle(title: string | null | undefined): string {
  return (title ?? "")
    .replace(/^[^\p{L}\p{N}]+/u, "")
    .replace(/^OC \| /, "")
    .trim();
}

function toolLabel(program: string | null | undefined, template: string | null | undefined): string {
  const name = program ?? "";
  if (template) {
    return name && name !== template ? `${name} · ${template}` : template;
  }
  return name;
}

function top(a: InboxStatus, b: InboxStatus): InboxStatus {
  return RANK[b] > RANK[a] ? b : a;
}

function cardName(terminal: Terminal, tabName: string | undefined): string {
  return (
    terminal.name ||
    cleanTitle(terminal.title) ||
    terminal.program ||
    tabName ||
    terminal.address
  );
}

function cardsFor(connection: ConnectionHandle): InboxCard[] {
  const snapshot = connection.getSnapshot();
  const state: State | null = snapshot.state;
  if (!state) return [];

  const environmentId = connection.id;
  const environmentInfo: EnvironmentInfo | undefined = snapshot.environment ?? state.environment;
  const environmentName = environmentInfo?.name ?? environmentId;
  const offline = snapshot.status !== "online";

  const terminals = Array.isArray(state.terminals) ? state.terminals : [];
  const listed = terminals.filter((terminal) => terminal.status !== null && terminal.status !== undefined);
  const kids = new Map<string, Terminal[]>();
  for (const terminal of terminals) {
    if (!terminal.parent) continue;
    const list = kids.get(terminal.parent);
    if (list) list.push(terminal);
    else kids.set(terminal.parent, [terminal]);
  }

  const tree = (address: string, seen: Set<string> = new Set()): Terminal[] => {
    const children = kids.get(address) ?? [];
    return children.flatMap((child) => {
      if (seen.has(child.address)) return [];
      seen.add(child.address);
      return [child, ...tree(child.address, seen)];
    });
  };

  const nested = new Set<string>();
  for (const children of kids.values()) {
    for (const child of children) nested.add(child.address);
  }

  const spaces = new Map((state.spaces ?? []).map((space) => [space.id, space]));
  const cards: InboxCard[] = [];

  for (const agent of listed) {
    if (nested.has(agent.address)) continue;
    const spaceId = agent.space ?? null;
    const tabId = agent.tab ?? null;
    const space = spaceId !== null ? spaces.get(spaceId) : undefined;
    const tab = tabId !== null ? space?.tabs?.find((entry) => entry.id === tabId) : undefined;
    const tabName = tab?.name ?? tabId ?? "";

    const subs: InboxSubCard[] = tree(agent.address).map((child) => {
      const status = helperStatus(child);
      return {
        key: terminalKey(environmentId, child.address),
        environment: environmentId,
        address: child.address,
        status,
        name: cardName(child, tabName),
        message: child.message ?? null,
        tool: toolLabel(child.program, child.template),
        terminal: child,
      };
    });

    let status = normalizeStatus(agent.status);
    for (const sub of subs) status = top(status, sub.status);

    cards.push({
      key: terminalKey(environmentId, agent.address),
      environment: environmentId,
      environmentName,
      address: agent.address,
      status,
      terminalStatus: agent.status,
      offline,
      connection: snapshot.status,
      name: cardName(agent, tabName),
      title: cleanTitle(agent.title),
      message: agent.message ?? null,
      spaceId,
      spaceName: space?.name ?? spaceId ?? "",
      tabId,
      tabName,
      tool: toolLabel(agent.program, agent.template),
      since: agent.since ?? null,
      terminal: agent,
      subs,
    });
  }

  return cards;
}

export function createInbox(initialConnections: ConnectionHandle[] = []): InboxStore {
  let connections = initialConnections;
  const listeners = new Set<() => void>();
  const unsubscribers = new Map<ConnectionHandle, () => void>();

  let snapshot: InboxSnapshot = { sections: [], machines: [] };

  function compute(): InboxSnapshot {
    const machines: InboxMachine[] = connections.map((connection) => {
      const state = connection.getSnapshot();
      return {
        id: connection.id,
        name: state.environment?.name ?? connection.id,
        status: state.status,
        offline: state.status !== "online",
        epoch: state.epoch,
      };
    });

    const envOrder = new Map<string, number>();
    connections.forEach((connection, index) => envOrder.set(connection.id, index));

    const all = connections.flatMap((connection) => cardsFor(connection));
    const sections: InboxSection[] = SECTIONS.map(([key, title]) => ({
      key,
      title,
      cards: all
        .filter((card) => card.status === key)
        .sort(
          (a, b) =>
            (b.since ?? 0) - (a.since ?? 0) ||
            (envOrder.get(a.environment) ?? 0) - (envOrder.get(b.environment) ?? 0) ||
            a.address.localeCompare(b.address),
        ),
    }));

    return { sections, machines };
  }

  function publish(): void {
    snapshot = compute();
    for (const listener of [...listeners]) listener();
  }

  function wire(): void {
    for (const connection of connections) {
      if (unsubscribers.has(connection)) continue;
      unsubscribers.set(connection, connection.subscribe(publish));
    }
  }

  wire();
  snapshot = compute();

  function unsubscribeAll(): void {
    for (const unsubscribe of unsubscribers.values()) unsubscribe();
    unsubscribers.clear();
  }

  return {
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setConnections: (next) => {
      unsubscribeAll();
      connections = next;
      wire();
      publish();
    },
    dispose: () => {
      unsubscribeAll();
      listeners.clear();
    },
  };
}

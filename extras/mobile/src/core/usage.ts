import type { ConnectionHandle } from "./connection.ts";
import type { UsageDoc } from "./protocol.ts";

export interface UsageLimit {
  name: string;
  left: number;
  resets_at: number | null;
}

export interface UsageMachine {
  id: string;
  name: string;
}

export interface UsageReading {
  environment: string;
  environmentName: string;
  tool: string;
  account: string | null;
  plan: string | null;
  state: string;
  error: string | null;
  at: number | null;
  limits: UsageLimit[];
}

export interface UsageMeter {
  key: string;
  tool: string;
  account: string | null;
  plan: string | null;
  machines: UsageMachine[];
  at: number | null;
  state: string;
  error: string | null;
  limits: UsageLimit[];
}

export interface UsageSnapshot {
  meters: UsageMeter[];
}

export interface UsageStore {
  getSnapshot(): UsageSnapshot;
  subscribe(listener: () => void): () => void;
  refresh(): Promise<UsageMeter[]>;
  setConnections(connections: ConnectionHandle[]): void;
  dispose(): void;
}

const TOOL_ORDER = ["claude", "codex", "antigravity", "opencode-go"];
const TOOL_LABEL: Record<string, string> = {
  claude: "Claude",
  codex: "Codex",
  antigravity: "Antigravity",
  "opencode-go": "OpenCode Go",
};

function toolLabel(tool: string): string {
  const key = String(tool ?? "").toLowerCase();
  return TOOL_LABEL[key] ?? (tool ? String(tool) : "Unknown");
}

function toolRank(tool: string): number {
  const index = TOOL_ORDER.indexOf(String(tool ?? "").toLowerCase());
  return index < 0 ? TOOL_ORDER.length : index;
}

function cmpMachine(a: UsageMachine, b: UsageMachine): number {
  return a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
}

export function parseUsageDoc(
  doc: UsageDoc | null | undefined,
  machine: UsageMachine,
): UsageReading[] {
  if (!doc || typeof doc !== "object" || !Array.isArray(doc.accounts)) return [];
  const docAt = typeof doc.at === "number" && Number.isFinite(doc.at) ? doc.at : null;
  const readings: UsageReading[] = [];
  for (const raw of doc.accounts) {
    if (!raw || typeof raw !== "object") continue;
    const account = raw as Record<string, unknown>;
    const limits = Array.isArray(account.limits)
      ? account.limits
          .filter((limit): limit is Record<string, unknown> => Boolean(limit && typeof limit === "object"))
          .map((limit) => ({
            name: typeof limit.name === "string" && limit.name ? limit.name : "Limit",
            left: Math.max(
              0,
              Math.min(
                100,
                typeof limit.left === "number" && Number.isFinite(limit.left) ? limit.left : 0,
              ),
            ),
            resets_at:
              typeof limit.resets_at === "number" && Number.isFinite(limit.resets_at)
                ? limit.resets_at
                : null,
          }))
      : [];
    readings.push({
      environment: machine.id,
      environmentName: machine.name,
      tool: typeof account.tool === "string" && account.tool ? account.tool : "unknown",
      account:
        typeof account.account === "string" && account.account.trim()
          ? account.account.trim()
          : null,
      plan:
        typeof account.plan === "string" && account.plan.trim() ? account.plan.trim() : null,
      state: typeof account.state === "string" ? account.state : "error",
      error:
        typeof account.error === "string" && account.error ? account.error : null,
      at:
        typeof account.at === "number" && Number.isFinite(account.at)
          ? account.at
          : docAt,
      limits,
    });
  }
  return readings;
}

export function mergeUsage(readings: UsageReading[]): UsageMeter[] {
  const groups = new Map<
    string,
    {
      key: string;
      tool: string;
      account: string | null;
      machines: Map<string, string>;
      readings: UsageReading[];
    }
  >();

  for (const reading of readings) {
    if (reading.state === "not-installed") continue;
    const who =
      reading.account !== null ? `account:${reading.account}` : `machine:${reading.environment}`;
    const key = `${reading.tool}\u0000${who}`;
    let group = groups.get(key);
    if (!group) {
      group = {
        key,
        tool: reading.tool,
        account: reading.account,
        machines: new Map(),
        readings: [],
      };
      groups.set(key, group);
    }
    group.readings.push(reading);
    if (!group.machines.has(reading.environment)) {
      group.machines.set(reading.environment, reading.environmentName);
    }
  }

  const out: UsageMeter[] = [];
  for (const group of groups.values()) {
    const sorted = [...group.readings].sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
    const newest = sorted[0];
    const plan = newest.plan ?? sorted.find((entry) => entry.plan)?.plan ?? null;
    out.push({
      key: group.key,
      tool: group.tool,
      account: group.account,
      plan,
      machines: [...group.machines.entries()]
        .map(([id, name]) => ({ id, name }))
        .sort(cmpMachine),
      at: newest.at,
      state: newest.state,
      error: newest.error,
      limits: newest.limits,
    });
  }

  out.sort(
    (a, b) =>
      toolRank(a.tool) - toolRank(b.tool) ||
      toolLabel(a.tool).localeCompare(toolLabel(b.tool)) ||
      (a.account ?? "").localeCompare(b.account ?? "") ||
      String(a.machines[0]?.name ?? "").localeCompare(String(b.machines[0]?.name ?? "")) ||
      String(a.machines[0]?.id ?? "").localeCompare(String(b.machines[0]?.id ?? "")),
  );
  return out;
}

export function createUsage(initialConnections: ConnectionHandle[] = []): UsageStore {
  let connections = initialConnections;
  const listeners = new Set<() => void>();
  const unsubscribers = new Map<ConnectionHandle, () => void>();
  const lastEpoch = new Map<ConnectionHandle, number>();
  const readingsByEnvironment = new Map<string, UsageReading[]>();
  let snapshot: UsageSnapshot = { meters: [] };

  function publish(): void {
    const readings = [...readingsByEnvironment.values()].flat();
    snapshot = { meters: mergeUsage(readings) };
    for (const listener of [...listeners]) listener();
  }

  async function refreshConnection(connection: ConnectionHandle): Promise<void> {
    const state = connection.getSnapshot();
    if (state.status !== "online") return;
    const machine: UsageMachine = {
      id: connection.id,
      name: state.environment?.name ?? connection.id,
    };
    try {
      const doc = await connection.request<UsageDoc | null>("usage.get");
      readingsByEnvironment.set(connection.id, parseUsageDoc(doc, machine));
      publish();
    } catch {
      // Keep the last reading for an offline or failing machine.
    }
  }

  function refresh(): Promise<UsageMeter[]> {
    const tasks = connections.map((connection) => refreshConnection(connection));
    return Promise.allSettled(tasks).then(() => snapshot.meters);
  }

  function wire(connection: ConnectionHandle): void {
    lastEpoch.set(connection, connection.getSnapshot().epoch);
    const unsubState = connection.subscribe(() => {
      const state = connection.getSnapshot();
      const previous = lastEpoch.get(connection) ?? 0;
      if (state.epoch === previous) return;
      lastEpoch.set(connection, state.epoch);
      if (state.status === "online") void refreshConnection(connection);
    });
    const unsubEvent = connection.onEvent((event) => {
      if (event === "usage") void refreshConnection(connection);
    });
    unsubscribers.set(connection, () => {
      unsubState();
      unsubEvent();
    });
  }

  function wireAll(): void {
    for (const connection of connections) wire(connection);
  }

  function unwireAll(): void {
    for (const unsubscribe of unsubscribers.values()) unsubscribe();
    unsubscribers.clear();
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
    refresh,
    setConnections: (next) => {
      unwireAll();
      connections = next;
      const ids = new Set(next.map((connection) => connection.id));
      for (const id of [...readingsByEnvironment.keys()]) {
        if (!ids.has(id)) readingsByEnvironment.delete(id);
      }
      wireAll();
      publish();
    },
    dispose: () => {
      unwireAll();
      listeners.clear();
    },
  };
}

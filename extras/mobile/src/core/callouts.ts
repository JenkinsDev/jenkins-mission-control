import type { KanbanBoardMachine, KanbanStore } from "./kanban.ts";

export interface Callout {
  id: number;
  kind: "decision" | "note";
  agent: string;
  card: string | null;
  title: string;
  body: string;
  created_at: number;
  read_at: number | null;
  closed_at: number | null;
  answer: string | null;
  options: string[] | null;
  /** True when the user may pick more than one option. Older servers leave it out. */
  multiple?: boolean;
}

export interface MachineCallouts {
  machineId: string;
  machineName: string;
  online: boolean;
  callouts: Callout[];
  error: string | null;
}

export interface CalloutsSnapshot {
  machines: MachineCallouts[];
}

export interface CalloutsStore {
  getSnapshot(): CalloutsSnapshot;
  subscribe(listener: () => void): () => void;
  answer(machineId: string, id: number, answer: string): Promise<void>;
  close(machineId: string, id: number): Promise<void>;
  markRead(machineId: string, id: number): Promise<void>;
  fetchCallout(machineId: string, id: number): Promise<Callout | null>;
  dispose(): void;
}

interface MachineRecord {
  machineName: string;
  online: boolean;
  callouts: Callout[];
  error: string | null;
}

// The text an answered decision sends to the agent's chat. The desktop inbox sends
// the same text (extras/herdr-app/mods/hd-inbox/callouts.js).
export function answerMessage(
  callout: { id: number; title: string },
  text: string,
): string {
  return `Answer to your decision #${callout.id} "${callout.title}": ${text}`;
}

function messageOf(err: unknown): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === "string" && err) return err;
  if (err && typeof err === "object") {
    const message = (err as { message?: unknown }).message;
    if (typeof message === "string" && message) return message;
  }
  return "The kanban request failed.";
}

function errorFromBody(body: unknown, status: number): string {
  if (body && typeof body === "object" && "error" in body) {
    const inner = (body as { error?: unknown }).error;
    if (inner && typeof inner === "object") {
      const message = (inner as { message?: unknown }).message;
      if (typeof message === "string" && message) return message;
    }
  }
  return `Request failed (${status}).`;
}

function parseCallout(raw: unknown): Callout | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Record<string, unknown>;
  if (
    typeof value.id !== "number" ||
    !Number.isFinite(value.id) ||
    (value.kind !== "decision" && value.kind !== "note") ||
    typeof value.agent !== "string" ||
    typeof value.title !== "string" ||
    typeof value.body !== "string" ||
    typeof value.created_at !== "number" ||
    !Number.isFinite(value.created_at)
  ) {
    return null;
  }
  const card = typeof value.card === "string" ? value.card : null;
  const read_at =
    typeof value.read_at === "number" && Number.isFinite(value.read_at)
      ? value.read_at
      : null;
  const closed_at =
    typeof value.closed_at === "number" && Number.isFinite(value.closed_at)
      ? value.closed_at
      : null;
  const answer = typeof value.answer === "string" ? value.answer : null;
  const options = Array.isArray(value.options)
    ? value.options.filter((entry): entry is string => typeof entry === "string")
    : null;
  const multiple = value.multiple === true && options !== null;
  return {
    id: value.id,
    kind: value.kind,
    agent: value.agent,
    card,
    title: value.title,
    body: value.body,
    created_at: value.created_at,
    read_at,
    closed_at,
    answer,
    options,
    multiple,
  };
}

function parseCalloutList(body: unknown): Callout[] {
  if (!body || typeof body !== "object") {
    throw new Error("The kanban answer was not readable.");
  }
  const list = (body as { callouts?: unknown }).callouts;
  if (!Array.isArray(list)) {
    throw new Error("The kanban answer was not readable.");
  }
  const out: Callout[] = [];
  for (const raw of list) {
    const callout = parseCallout(raw);
    if (!callout) throw new Error("The kanban answer was not readable.");
    out.push(callout);
  }
  return sortNewestFirst(out);
}

function parseSingleCallout(body: unknown): Callout {
  const callout = parseCallout(body);
  if (!callout) throw new Error("The kanban answer was not readable.");
  return callout;
}

function sortNewestFirst(callouts: Callout[]): Callout[] {
  return [...callouts].sort(
    (a, b) => b.created_at - a.created_at || b.id - a.id,
  );
}

// Each online machine is also asked again on this interval, in case a kanban rev
// event was missed.
export const CALLOUT_POLL_MS = 30_000;

// Every pending callout, as the desktop inbox asks for them, and the newest callouts
// of any state for the Earlier lane. Asking only for the newest of any state would
// drop an old open decision once enough newer callouts exist.
export const PENDING_PATH = "/callouts?pending=1&limit=500";
export const RECENT_PATH = "/callouts?limit=50";
// The largest read the kanban server allows, for a callout the two lists above do not hold.
export const CALLOUT_LOOKUP_PATH = "/callouts?limit=500";

export interface CalloutsOptions {
  pollMs?: number;
}

export function createCallouts(
  kanban: KanbanStore,
  { pollMs = CALLOUT_POLL_MS }: CalloutsOptions = {},
): CalloutsStore {
  const records = new Map<string, MachineRecord>();
  const listeners = new Set<() => void>();
  const attemptedRev = new Map<string, number | null>();
  const wasOnline = new Map<string, boolean>();
  const inflight = new Map<string, Promise<void>>();
  let disposed = false;
  let snapshot: CalloutsSnapshot = { machines: [] };

  function buildSnapshot(): CalloutsSnapshot {
    const boards = kanban.getSnapshot().boards;
    const machines: MachineCallouts[] = [];
    for (const board of boards) {
      const record = records.get(board.id);
      if (!record) continue;
      machines.push({
        machineId: board.id,
        machineName: board.name,
        online: board.online,
        callouts: record.callouts,
        error: record.error,
      });
    }
    return { machines };
  }

  function publish(): void {
    snapshot = buildSnapshot();
    for (const listener of [...listeners]) listener();
  }

  async function fetchList(machineId: string, path: string): Promise<Callout[]> {
    const response = await kanban.requestOn(machineId, "GET", path);
    if (!response || typeof response.status !== "number") {
      throw new Error("The kanban answer was not readable.");
    }
    if (response.status < 200 || response.status >= 300) {
      throw new Error(errorFromBody(response.body, response.status));
    }
    return parseCalloutList(response.body);
  }

  async function refresh(board: KanbanBoardMachine, rev: number | null): Promise<void> {
    const id = board.id;
    const record = records.get(id);
    if (!record) return;
    try {
      const [pending, recent] = await Promise.all([
        fetchList(id, PENDING_PATH),
        fetchList(id, RECENT_PATH),
      ]);
      if (disposed) return;
      const byId = new Map<number, Callout>();
      for (const callout of recent) byId.set(callout.id, callout);
      for (const callout of pending) byId.set(callout.id, callout);
      const callouts = sortNewestFirst([...byId.values()]);
      const current = records.get(id);
      if (!current) return;
      current.callouts = callouts;
      current.error = null;
      attemptedRev.set(id, rev);
      publish();
    } catch (err) {
      if (disposed) return;
      const current = records.get(id);
      if (!current) return;
      current.error = messageOf(err);
      attemptedRev.set(id, rev);
      publish();
    }
  }

  function startFetch(board: KanbanBoardMachine): void {
    if (inflight.has(board.id)) return;
    const task = refresh(board, board.rev).finally(() => {
      if (inflight.get(board.id) === task) inflight.delete(board.id);
      if (!disposed) sync(false);
    });
    inflight.set(board.id, task);
  }

  function sync(initial: boolean): void {
    if (disposed) return;
    const boards = kanban.getSnapshot().boards;
    const present = new Set(boards.map((board) => board.id));
    let changed = false;

    for (const id of [...records.keys()]) {
      if (present.has(id)) continue;
      records.delete(id);
      attemptedRev.delete(id);
      wasOnline.delete(id);
      changed = true;
    }

    for (const board of boards) {
      let record = records.get(board.id);
      if (!record) {
        record = {
          machineName: board.name,
          online: board.online,
          callouts: [],
          error: null,
        };
        records.set(board.id, record);
        changed = true;
      }
      if (record.machineName !== board.name || record.online !== board.online) {
        record.machineName = board.name;
        record.online = board.online;
        changed = true;
      }

      const previouslyOnline = wasOnline.get(board.id) ?? false;
      wasOnline.set(board.id, board.online);
      const needsFetch =
        board.online &&
        (!attemptedRev.has(board.id) ||
          !previouslyOnline ||
          attemptedRev.get(board.id) !== board.rev);
      if (needsFetch && !inflight.has(board.id)) startFetch(board);
    }

    if (changed || initial) publish();
  }

  async function patch(machineId: string, id: number, body: Record<string, unknown>): Promise<void> {
    const response = await kanban.requestOn(machineId, "PATCH", `/callouts/${id}`, body);
    if (!response || typeof response.status !== "number") {
      throw new Error("The kanban answer was not readable.");
    }
    if (response.status < 200 || response.status >= 300) {
      throw new Error(errorFromBody(response.body, response.status));
    }
    const updated = parseSingleCallout(response.body);
    const record = records.get(machineId);
    if (!record) return;
    const index = record.callouts.findIndex((callout) => callout.id === updated.id);
    if (index >= 0) {
      const next = record.callouts.slice();
      next[index] = updated;
      record.callouts = sortNewestFirst(next);
    } else {
      record.callouts = sortNewestFirst([...record.callouts, updated]);
    }
    record.error = null;
    publish();
  }

  const unsubscribe = kanban.subscribe(() => sync(false));
  sync(true);
  const poll = setInterval(() => {
    if (disposed) return;
    for (const board of kanban.getSnapshot().boards) {
      if (board.online && records.has(board.id)) startFetch(board);
    }
  }, pollMs);

  return {
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    answer: (machineId, id, answer) => patch(machineId, id, { answer }),
    close: (machineId, id) => patch(machineId, id, { closed: true }),
    markRead: (machineId, id) => patch(machineId, id, { read: true }),
    // For a link to a callout outside the lists: the server has no single-callout read, so
    // ask for the largest list and find it by id. Null when it falls outside that list too.
    fetchCallout: async (machineId, id) => {
      const callouts = await fetchList(machineId, CALLOUT_LOOKUP_PATH);
      return callouts.find((callout) => callout.id === id) ?? null;
    },
    dispose: () => {
      disposed = true;
      clearInterval(poll);
      unsubscribe();
      listeners.clear();
    },
  };
}

/**
 * The picks after a tap on `option`. A multi-select decision toggles it;
 * otherwise it replaces the pick, and a second tap clears it.
 */
export function togglePick(picked: string[], option: string, multiple: boolean): string[] {
  if (picked.includes(option)) return picked.filter((entry) => entry !== option);
  return multiple ? [...picked, option] : [option];
}

/** The answer text for the picks: in the decision's order, joined with ", ". */
export function pickedAnswer(options: string[], picked: string[]): string | null {
  const chosen = options.filter((option) => picked.includes(option));
  return chosen.length > 0 ? chosen.join(", ") : null;
}

/**
 * The options an answer chose, for showing an answered decision. A
 * multi-select answer counts only when it is exactly the chosen options
 * joined with ", "; anything else is a written answer and chooses none.
 */
export function answeredOptions(options: string[], answer: string, multiple: boolean): string[] {
  if (options.includes(answer)) return [answer];
  if (!multiple) return [];
  const parts = answer.split(", ");
  const chosen = options.filter((option) => parts.includes(option));
  return chosen.length > 0 && chosen.join(", ") === answer ? chosen : [];
}

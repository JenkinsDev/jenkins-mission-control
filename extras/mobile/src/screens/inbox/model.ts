import type {
  ConnectionStatus,
  InboxCard,
  InboxMachine,
  InboxSection,
  InboxSnapshot,
  InboxStatus,
  InboxSubCard,
} from "../../core/index.ts";

const SUBS_SHOWN = 3;

export interface InboxSelection {
  cardKey: string;
  helperKey: string | null;
}

export interface CardRowModel {
  key: string;
  environment: string;
  address: string;
  status: InboxStatus;
  name: string;
  age: string;
  line: string | null;
  subtitle: string;
  helpers: HelperRowModel[];
  moreLabel: string | null;
}

export interface HelperRowModel {
  key: string;
  cardKey: string;
  environment: string;
  address: string;
  status: InboxStatus;
  name: string;
  line: string;
}

export interface MachineChipItem {
  value: string;
  label: string;
  count: number;
}

export interface ActionTarget {
  environment: string;
  environmentName: string;
  address: string;
  name: string;
  role: "agent" | "helper";
  status: InboxStatus;
  connection: ConnectionStatus;
  online: boolean;
  canStop: boolean;
  helperCount: number;
  subtitle: string;
}

function cleanTitle(title: string | null | undefined): string {
  return (title ?? "")
    .replace(/^[^\p{L}\p{N}]+/u, "")
    .replace(/^OC \| /, "")
    .trim();
}

function connectionLabel(connection: ConnectionStatus): string | null {
  if (connection === "online") return null;
  if (connection === "unauthorised") return "needs pairing again";
  if (connection === "connecting") return "connecting";
  return "offline";
}

export function connectionNotice(environmentName: string, connection: ConnectionStatus): string | null {
  if (connection === "online") return null;
  if (connection === "unauthorised") return `Pair ${environmentName} again to use its agents.`;
  if (connection === "connecting") return `Actions are disabled while ${environmentName} connects.`;
  return `Stop and close are disabled while ${environmentName} is offline.`;
}

export function inboxTitle(sections: InboxSection[]): string {
  const blocked = sections.find((section) => section.key === "blocked")?.cards.length ?? 0;
  if (blocked === 0) return "Inbox";
  return `${blocked} ${blocked === 1 ? "needs" : "need"} you`;
}

export function visibleSections(sections: InboxSection[], environment: string | null): InboxSection[] {
  return sections
    .map((section) => ({
      ...section,
      cards:
        environment === null
          ? section.cards
          : section.cards.filter((card) => card.environment === environment),
    }))
    .filter((section) => section.cards.length > 0);
}

export function cardCountsByEnvironment(sections: InboxSection[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const section of sections) {
    for (const card of section.cards) {
      counts.set(card.environment, (counts.get(card.environment) ?? 0) + 1);
    }
  }
  return counts;
}

export function machineChips(sections: InboxSection[], machines: InboxMachine[]): MachineChipItem[] {
  const counts = cardCountsByEnvironment(sections);
  let total = 0;
  for (const count of counts.values()) total += count;
  return [
    { value: "all", label: "All", count: total },
    ...machines.map((machine) => ({
      value: machine.id,
      label: machine.name,
      count: counts.get(machine.id) ?? 0,
    })),
  ];
}

export function offlineMachines(machines: InboxMachine[], environment: string | null): InboxMachine[] {
  return machines.filter(
    (machine) =>
      (machine.status === "offline" || machine.status === "unauthorised") &&
      (environment === null || machine.id === environment),
  );
}

export function isLoadingInbox(snapshot: InboxSnapshot): boolean {
  const total = snapshot.sections.reduce((sum, section) => sum + section.cards.length, 0);
  return (
    snapshot.machines.length > 0 &&
    total === 0 &&
    snapshot.machines.every((machine) => machine.status === "connecting")
  );
}

export function ageLabel(since: number | null, now: number): string {
  if (!since) return "";
  const seconds = Math.max(0, (now - since) / 1000);
  if (seconds < 60) return "now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h`;
  return `${Math.floor(seconds / 86400)}d`;
}

export function lastSeenLabel(seenAt: number | null, now: number): string | null {
  if (seenAt === null) return null;
  const seconds = Math.max(0, (now - seenAt) / 1000);
  if (seconds < 60) return "just now";
  if (seconds < 3600) {
    const minutes = Math.floor(seconds / 60);
    return `${minutes} minute${minutes === 1 ? "" : "s"} ago`;
  }
  if (seconds < 86400) {
    const hours = Math.floor(seconds / 3600);
    return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  }
  const days = Math.floor(seconds / 86400);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}

export function offlineSubtitle(seenAt: number | null, now: number, agentCount: number): string {
  const seen = lastSeenLabel(seenAt, now);
  const base = seen ? `Last seen ${seen}` : "Offline";
  if (agentCount <= 0) return base;
  return `${base}, ${agentCount} agent${agentCount === 1 ? "" : "s"}`;
}

export function doingLine(card: InboxCard): string | null {
  if (card.status === "blocked" && card.terminalStatus === "blocked") {
    const detail =
      card.message && card.message !== "Waiting for your answer" ? ` · ${card.message}` : "";
    return `Waiting for your answer${detail}`;
  }
  if (card.message) return card.message;
  if (card.title && card.title !== card.name) return card.title;
  return null;
}

function helperLine(sub: InboxSubCard): string {
  return sub.message || cleanTitle(sub.terminal.title) || sub.tool || "";
}

function cardSubtitle(card: InboxCard, showMachine: boolean): string {
  const parts = showMachine ? [card.spaceName, card.environmentName] : [card.spaceName];
  const note = connectionLabel(card.connection);
  if (note) parts.push(note);
  return parts.filter((part) => part.trim().length > 0).join(" · ");
}

function toHelperRow(card: InboxCard, sub: InboxSubCard): HelperRowModel {
  return {
    key: sub.key,
    cardKey: card.key,
    environment: sub.environment,
    address: sub.address,
    status: sub.status,
    name: sub.name || sub.address,
    line: helperLine(sub),
  };
}

export function toCardRow(
  card: InboxCard,
  now: number,
  expanded: boolean,
  showMachine = true,
): CardRowModel {
  const all = card.subs;
  const visible = expanded ? all : all.slice(0, SUBS_SHOWN);
  const hidden = Math.max(0, all.length - SUBS_SHOWN);
  const moreLabel = hidden > 0 ? (expanded ? "Show fewer" : `+${hidden} more`) : null;
  return {
    key: card.key,
    environment: card.environment,
    address: card.address,
    status: card.status,
    name: card.name,
    age: ageLabel(card.since, now),
    line: doingLine(card),
    subtitle: cardSubtitle(card, showMachine),
    helpers: visible.map((sub) => toHelperRow(card, sub)),
    moreLabel,
  };
}

export function sameHelperRow(a: HelperRowModel, b: HelperRowModel): boolean {
  return (
    a.key === b.key &&
    a.cardKey === b.cardKey &&
    a.environment === b.environment &&
    a.address === b.address &&
    a.status === b.status &&
    a.name === b.name &&
    a.line === b.line
  );
}

export function sameCardRow(a: CardRowModel, b: CardRowModel): boolean {
  return (
    a.key === b.key &&
    a.environment === b.environment &&
    a.address === b.address &&
    a.status === b.status &&
    a.name === b.name &&
    a.age === b.age &&
    a.line === b.line &&
    a.subtitle === b.subtitle &&
    a.moreLabel === b.moreLabel &&
    a.helpers.length === b.helpers.length &&
    a.helpers.every((helper, index) => sameHelperRow(helper, b.helpers[index]))
  );
}

export function descendantCount(subs: InboxSubCard[], parentAddress: string): number {
  const children = new Map<string, InboxSubCard[]>();
  for (const sub of subs) {
    const parent = sub.terminal.parent;
    if (!parent) continue;
    const list = children.get(parent);
    if (list) list.push(sub);
    else children.set(parent, [sub]);
  }
  let count = 0;
  const seen = new Set<string>();
  const queue = [...(children.get(parentAddress) ?? [])];
  while (queue.length > 0) {
    const sub = queue.shift();
    if (!sub || seen.has(sub.address)) continue;
    seen.add(sub.address);
    count += 1;
    queue.push(...(children.get(sub.address) ?? []));
  }
  return count;
}

export function closeNote(helperCount: number, role: "agent" | "helper" = "agent"): string {
  const noun = role === "helper" ? "helper" : "agent";
  if (helperCount > 0) {
    return `Closes the ${noun} and ends ${helperCount} helper${helperCount === 1 ? "" : "s"}.`;
  }
  return `Closes the ${noun}. No helpers close with it.`;
}

export function resolveTarget(
  snapshot: InboxSnapshot,
  selection: InboxSelection,
): ActionTarget | null {
  let card: InboxCard | undefined;
  for (const section of snapshot.sections) {
    card = section.cards.find((entry) => entry.key === selection.cardKey);
    if (card) break;
  }
  if (!card) return null;

  const online = card.connection === "online";

  if (selection.helperKey !== null) {
    const helper = card.subs.find((sub) => sub.key === selection.helperKey);
    if (!helper) return null;
    const subtitle = [card.spaceName, card.environmentName, "helper"]
      .filter((part) => part.trim().length > 0)
      .join(" · ");
    return {
      environment: helper.environment,
      environmentName: card.environmentName,
      address: helper.address,
      name: helper.name || helper.address,
      role: "helper",
      status: helper.status,
      connection: card.connection,
      online,
      canStop: online && (helper.status === "working" || helper.status === "blocked"),
      helperCount: descendantCount(card.subs, helper.address),
      subtitle,
    };
  }

  const subtitle = [card.spaceName, card.environmentName, card.tool]
    .filter((part) => part.trim().length > 0)
    .join(" · ");
  return {
    environment: card.environment,
    environmentName: card.environmentName,
    address: card.address,
    name: card.name,
    role: "agent",
    status: card.status,
    connection: card.connection,
    online,
    canStop: online && (card.status === "working" || card.status === "blocked"),
    helperCount: card.subs.length,
    subtitle,
  };
}

export function failureText(what: string, err: unknown): string {
  let detail = "";
  if (err instanceof Error) detail = err.message;
  else if (typeof err === "string") detail = err;
  detail = detail.trim();
  return detail ? `Could not ${what}: ${detail}` : `Could not ${what}.`;
}

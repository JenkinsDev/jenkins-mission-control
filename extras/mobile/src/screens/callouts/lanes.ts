import type { Callout, CalloutsSnapshot } from '../../core/callouts.ts';

/** One callout with the machine it came from. */
export interface CalloutItem {
  machineId: string;
  machineName: string;
  online: boolean;
  callout: Callout;
}

/** The Callouts page's three lanes. */
export interface CalloutLanes {
  /** Open decisions. */
  decisions: CalloutItem[];
  /** Notes not read yet. */
  unread: CalloutItem[];
  /** Answered or closed decisions, and notes already read. */
  earlier: CalloutItem[];
}

export function isOpenDecision(callout: Callout): boolean {
  return callout.kind === 'decision' && callout.closed_at === null;
}

export function isUnreadNote(callout: Callout): boolean {
  return callout.kind === 'note' && callout.read_at === null;
}

function newestFirst(a: CalloutItem, b: CalloutItem): number {
  return (
    b.callout.created_at - a.callout.created_at ||
    b.callout.id - a.callout.id ||
    a.machineId.localeCompare(b.machineId)
  );
}

/**
 * Sorts every machine's callouts into the three lanes, each newest first across
 * machines. A machine id keeps only that machine's callouts; null keeps them all.
 */
export function buildCalloutLanes(
  snapshot: CalloutsSnapshot,
  machineId: string | null = null,
): CalloutLanes {
  const lanes: CalloutLanes = { decisions: [], unread: [], earlier: [] };
  for (const machine of snapshot.machines) {
    if (machineId !== null && machine.machineId !== machineId) continue;
    for (const callout of machine.callouts) {
      const item: CalloutItem = {
        machineId: machine.machineId,
        machineName: machine.machineName,
        online: machine.online,
        callout,
      };
      if (isOpenDecision(callout)) lanes.decisions.push(item);
      else if (isUnreadNote(callout)) lanes.unread.push(item);
      else lanes.earlier.push(item);
    }
  }
  lanes.decisions.sort(newestFirst);
  lanes.unread.sort(newestFirst);
  lanes.earlier.sort(newestFirst);
  return lanes;
}

/**
 * Open decisions on every machine, or on one machine, for the dock's badge and
 * the Agents page's link row.
 */
export function countOpenDecisions(
  snapshot: CalloutsSnapshot,
  machineId: string | null = null,
): number {
  let count = 0;
  for (const machine of snapshot.machines) {
    if (machineId !== null && machine.machineId !== machineId) continue;
    for (const callout of machine.callouts) {
      if (isOpenDecision(callout)) count += 1;
    }
  }
  return count;
}

/** "t94", "t94 and t102", "t94, t102 and t7". */
export function joinNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

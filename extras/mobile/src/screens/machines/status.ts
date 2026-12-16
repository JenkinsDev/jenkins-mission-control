import type { ConnectionSnapshot, ConnectionStatus } from '../../core/index.ts';

export const STATUS_LABELS: Record<ConnectionStatus, string> = {
  online: 'Online',
  connecting: 'Connecting…',
  offline: 'Offline',
  unauthorised: 'Needs pairing again',
};

export function lastSeenText(seenAt: number | null, now: number): string {
  if (seenAt === null) return 'Last seen unknown';
  const elapsed = Math.max(0, now - seenAt);
  if (elapsed < 60_000) return 'Last seen just now';
  const minutes = Math.floor(elapsed / 60_000);
  if (minutes < 60) return `Last seen ${minutes} minute${minutes === 1 ? '' : 's'} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Last seen ${hours} hour${hours === 1 ? '' : 's'} ago`;
  const days = Math.floor(hours / 24);
  return `Last seen ${days} day${days === 1 ? '' : 's'} ago`;
}

export function machineDescription(snapshot: ConnectionSnapshot | null, now: number): string | undefined {
  if (!snapshot) return undefined;
  if (snapshot.status === 'offline') return lastSeenText(snapshot.seenAt, now);
  if (snapshot.status === 'connecting') return undefined;
  if (snapshot.status === 'unauthorised') {
    return 'Pair it again with a new code from Mission Control on the computer.';
  }
  const state = snapshot.state;
  if (!state) return 'Connected';
  const agents = state.terminals.filter(
    (terminal) => terminal.status !== null && terminal.status !== undefined && !terminal.parent,
  ).length;
  const count = agents === 0 ? 'No agents' : `${agents} agent${agents === 1 ? '' : 's'}`;
  return state.kanban.available ? `${count} · Kanban is kept here` : count;
}

import type { NotificationPermission } from '../../app/notifications.ts';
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

/** Whether a machine can send this phone notifications, from what its bridge said in hello. */
export function notificationDescription(snapshot: ConnectionSnapshot | null): string {
  if (!snapshot) return 'Known once it connects';
  const { features } = snapshot;
  // Features come with hello, so a machine not reached since the app started hasn't said yet.
  if (features.length === 0 && snapshot.status !== 'online') return 'Known once it connects';
  if (!features.includes('alerts')) return 'Update its bridge to get notifications';
  if (!features.includes('push')) return "Can't send notifications. It has no Firebase key.";
  return 'Can send notifications';
}

/** The line under Notifications for the phone's own permission. */
export function permissionDescription(permission: NotificationPermission): string | undefined {
  switch (permission) {
    case 'granted':
      return 'Allowed on this phone';
    case 'ask':
      return 'Tap to allow them when an agent needs you';
    case 'settings':
      return 'Turned off. Tap to open Android settings.';
    case 'unknown':
      return undefined;
  }
}

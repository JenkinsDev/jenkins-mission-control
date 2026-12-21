import { useSyncExternalStore } from 'react';

/** A callout a notification asked to open. The Callouts page opens it and takes it. */
export interface CalloutLink {
  machineId: string;
  id: number;
}

let pending: CalloutLink | null = null;
const listeners = new Set<() => void>();

function publish(next: CalloutLink | null): void {
  pending = next;
  for (const listener of [...listeners]) listener();
}

export function openCalloutLink(link: CalloutLink): void {
  publish({ ...link });
}

export function takeCalloutLink(): CalloutLink | null {
  const link = pending;
  if (link) publish(null);
  return link;
}

export function useCalloutLink(): CalloutLink | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => pending,
  );
}

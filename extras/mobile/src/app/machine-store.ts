import { useSyncExternalStore } from 'react';

import type { Storage } from '../core/storage.ts';

const STORAGE_KEY = 'mc.machine';

let current: string | null = null;
let storage: Storage | null = null;
const listeners = new Set<() => void>();

function readChoice(value: string | null): string | null {
  return value === null || value === '' ? null : value;
}

/** Reads the stored machine choice. A missing or empty value means All. */
export function connectMachineStorage(next: Storage): void {
  storage = next;
  const value = readChoice(next.getItem(STORAGE_KEY));
  if (value !== current) {
    current = value;
    for (const listener of [...listeners]) listener();
  }
}

/** The chosen machine id, or null for All. */
export function getMachineChoice(): string | null {
  return current;
}

/** A machine that is no longer paired counts as All. */
export function resolveMachineChoice(
  choice: string | null,
  machineIds: readonly string[],
): string | null {
  return choice !== null && machineIds.includes(choice) ? choice : null;
}

export function setMachineChoice(id: string | null): void {
  if (id === current) return;
  current = id;
  if (id === null) storage?.removeItem(STORAGE_KEY);
  else storage?.setItem(STORAGE_KEY, id);
  for (const listener of [...listeners]) listener();
}

export function useMachineChoice(): string | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => current,
  );
}

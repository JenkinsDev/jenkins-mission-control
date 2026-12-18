import { useSyncExternalStore } from 'react';

import type { Storage } from '../core/storage.ts';

export type BackgroundId = 'wake' | 'curtains' | 'ink' | 'shallows' | 'lanterns';

export interface BackgroundInfo {
  id: BackgroundId;
  name: string;
  text: string;
}

/** The backgrounds in the order Settings shows them. Wake is the default. */
export const BACKGROUNDS: readonly BackgroundInfo[] = [
  { id: 'wake', name: 'Wake', text: 'A slow aurora that swirls around your finger.' },
  { id: 'curtains', name: 'Curtains', text: 'Folds of light that hang from the top of the screen.' },
  { id: 'ink', name: 'Ink', text: 'Marbled ink that drifts down through dark water.' },
  { id: 'shallows', name: 'Shallows', text: 'Light on the floor of a pool. It dims as you scroll down.' },
  { id: 'lanterns', name: 'Lanterns', text: 'One light for each agent, in the colour of its state.' },
];

export const DEFAULT_BACKGROUND: BackgroundId = 'wake';
const STORAGE_KEY = 'mc.background';

let current: BackgroundId = DEFAULT_BACKGROUND;
let storage: Storage | null = null;
const listeners = new Set<() => void>();

export function isBackgroundId(value: unknown): value is BackgroundId {
  return BACKGROUNDS.some((b) => b.id === value);
}

/** Reads the stored choice. An unknown or missing value falls back to Wake. */
export function connectBackgroundStorage(next: Storage): void {
  storage = next;
  const stored = next.getItem(STORAGE_KEY);
  const value = isBackgroundId(stored) ? stored : DEFAULT_BACKGROUND;
  if (value !== current) {
    current = value;
    for (const listener of [...listeners]) listener();
  }
}

export function getBackground(): BackgroundId {
  return current;
}

export function setBackground(id: BackgroundId): void {
  if (id === current) return;
  current = id;
  storage?.setItem(STORAGE_KEY, id);
  for (const listener of [...listeners]) listener();
}

export function useBackground(): BackgroundId {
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

import { useSyncExternalStore } from 'react';

import type { NewParams, TabName } from './routes.ts';

export interface TabsState {
  tab: TabName;
  newKey: number;
  newParams: NewParams;
}

let state: TabsState = { tab: 'inbox', newKey: 0, newParams: {} };
const listeners = new Set<() => void>();

function publish(next: TabsState): void {
  state = next;
  for (const listener of [...listeners]) listener();
}

export function setTab(tab: TabName): void {
  if (state.tab === tab) return;
  publish({ ...state, tab });
}

export function openNewAgent(params?: NewParams): void {
  publish({
    tab: 'new',
    newKey: state.newKey + 1,
    newParams: params ?? {},
  });
}

export function useTabsState(): TabsState {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => state,
  );
}

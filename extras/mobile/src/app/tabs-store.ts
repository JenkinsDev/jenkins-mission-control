import { useSyncExternalStore } from 'react';

import type { NewParams, TabName } from './routes.ts';
import type { PageIndex } from './shell.ts';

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

/** The page a tab name opens in the redesigned shell. New is the + sheet's New agent. */
export function pageForTab(tab: TabName): PageIndex | null {
  switch (tab) {
    case 'inbox':
      return 0;
    case 'callouts':
      return 1;
    case 'spaces':
    case 'usage':
      return 2;
    case 'kanban':
      return 3;
    case 'new':
      return null;
  }
}

/** The tab name kept in the store for a page the user swiped to. */
export function tabForPage(page: PageIndex): TabName {
  if (page === 0) return 'inbox';
  if (page === 1) return 'callouts';
  if (page === 2) return 'spaces';
  return 'kanban';
}

export function setTab(tab: TabName): void {
  if (state.tab === tab) return;
  if (tab === 'new') {
    publish({ tab: 'new', newKey: state.newKey + 1, newParams: {} });
    return;
  }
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

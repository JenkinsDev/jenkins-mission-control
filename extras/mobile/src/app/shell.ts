import { createContext, useContext } from 'react';
import type { SharedValue } from 'react-native-reanimated';

export type PageIndex = 0 | 1 | 2; // Home, Environments, Kanban

export interface Shell {
  page: SharedValue<number>; // 0..2, fractional while swiping
  homeScrollY: SharedValue<number>; // Home's scroll offset in dp
  goTo(page: PageIndex): void;
  openPlus(form?: 'agent' | 'space' | 'card'): void;
}

export const ShellContext = createContext<Shell | null>(null);

export function useShell(): Shell {
  const shell = useContext(ShellContext);
  if (!shell) throw new Error('useShell needs a ShellContext provider');
  return shell;
}

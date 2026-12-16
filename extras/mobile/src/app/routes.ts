import { createContext, useContext } from 'react';

export type TabName = 'inbox' | 'kanban' | 'new' | 'spaces' | 'usage';

export interface AgentParams {
  environment: string;
  terminal: string;
}

export interface CardParams {
  card: string;
}

/** Fields New starts with. Anything left out is for the user to choose. */
export interface NewParams {
  environment?: string;
  space?: string;
  folder?: string;
  message?: string;
}

/** What a screen may ask navigation to do. Screens never import the navigation library. */
export interface Nav {
  tab(name: TabName): void;
  agent(params: AgentParams): void;
  card(params: CardParams): void;
  newAgent(params?: NewParams): void;
  machines(): void;
  pair(link?: string): void;
  back(): void;
}

export const NavContext = createContext<Nav | null>(null);

export function useNav(): Nav {
  const nav = useContext(NavContext);
  if (!nav) throw new Error('useNav needs a NavContext provider');
  return nav;
}

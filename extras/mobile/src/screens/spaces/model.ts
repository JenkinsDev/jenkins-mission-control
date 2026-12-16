import type { State, Terminal } from '../../core/protocol.ts';

export type AgentStatus = 'blocked' | 'working' | 'done' | 'idle';

export interface AgentRowModel {
  address: string;
  name: string;
  status: AgentStatus;
  helper: boolean;
  depth: number;
}

export interface TabModel {
  id: string;
  name: string;
  agents: AgentRowModel[];
}

export interface SpaceModel {
  id: string;
  name: string;
  folder: string;
  color: string | null;
  tabs: TabModel[];
}

function cleanTitle(title: string | null | undefined): string {
  return (title ?? '')
    .replace(/^[^\p{L}\p{N}]+/u, '')
    .replace(/^OC \| /, '')
    .trim();
}

function agentName(terminal: Terminal, tabName: string): string {
  const named = (terminal.name ?? '').trim();
  if (named) return named;
  const live = cleanTitle(terminal.title);
  if (live) return live;
  const program = (terminal.program ?? '').trim();
  if (program) return program;
  const template = (terminal.template ?? '').trim();
  if (template) return template;
  if (tabName) return tabName;
  return terminal.address;
}

export function normalizeAgentStatus(
  status: Terminal['status'],
  helper: boolean,
): AgentStatus {
  if (status === 'blocked' || status === 'error') return 'blocked';
  if (status === 'working') return 'working';
  if (status === 'done') return helper ? 'idle' : 'done';
  return 'idle';
}

function buildSpaceTabs(space: NonNullable<State['spaces']>[number], terminals: Terminal[]): TabModel[] {
  const byAddress = new Map(terminals.map((terminal) => [terminal.address, terminal]));
  const children = new Map<string, Terminal[]>();
  for (const terminal of terminals) {
    if (!terminal.parent) continue;
    const list = children.get(terminal.parent);
    if (list) list.push(terminal);
    else children.set(terminal.parent, [terminal]);
  }

  const rawTabs = Array.isArray(space.tabs) ? space.tabs : [];
  return rawTabs.map((tab, index) => {
    const name = (tab.name ?? '').trim() || String(index + 1);
    const addresses = new Set<string>(Array.isArray(tab.terminals) ? tab.terminals : []);
    for (const terminal of terminals) {
      if (terminal.space === space.id && terminal.tab === tab.id) addresses.add(terminal.address);
    }
    const present = new Set<string>();
    for (const address of addresses) {
      if (byAddress.has(address)) present.add(address);
    }
    const list = terminals.filter((terminal) => present.has(terminal.address));
    const top = list.filter(
      (terminal) =>
        terminal.status !== null &&
        terminal.status !== undefined &&
        !(terminal.parent && present.has(terminal.parent)),
    );

    const rows: AgentRowModel[] = [];
    const seen = new Set<string>();
    const walk = (terminal: Terminal, depth: number, helper: boolean): void => {
      if (seen.has(terminal.address)) return;
      seen.add(terminal.address);
      rows.push({
        address: terminal.address,
        name: agentName(terminal, name),
        status: normalizeAgentStatus(terminal.status, helper),
        helper,
        depth,
      });
      for (const child of children.get(terminal.address) ?? []) walk(child, depth + 1, true);
    };
    for (const terminal of top) walk(terminal, 0, false);
    return { id: tab.id, name, agents: rows };
  });
}

export function buildSpaces(state: State | null): SpaceModel[] {
  if (!state || !Array.isArray(state.spaces)) return [];
  const terminals = Array.isArray(state.terminals) ? state.terminals : [];
  return state.spaces.map((space) => ({
    id: space.id,
    name: (space.name ?? '').trim() || space.id,
    folder: space.folder ?? '',
    color: space.color ?? null,
    tabs: buildSpaceTabs(space, terminals),
  }));
}

export function filterSpaces(spaces: SpaceModel[], query: string): SpaceModel[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return spaces;
  const matches = (value: string): boolean => value.toLowerCase().includes(needle);
  const out: SpaceModel[] = [];
  for (const space of spaces) {
    if (matches(space.name) || matches(space.folder)) {
      out.push(space);
      continue;
    }
    const tabs: TabModel[] = [];
    for (const tab of space.tabs) {
      if (matches(tab.name)) {
        tabs.push(tab);
        continue;
      }
      const agents = tab.agents.filter((agent) => matches(agent.name));
      if (agents.length) tabs.push({ ...tab, agents });
    }
    if (tabs.length) out.push({ ...space, tabs });
  }
  return out;
}

export function lastSeenText(seenAt: number | null, now: number): string | null {
  if (typeof seenAt !== 'number' || !Number.isFinite(seenAt)) return null;
  const seconds = Math.max(0, Math.floor((now - seenAt) / 1000));
  if (seconds < 60) return 'last seen just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) {
    return `last seen ${minutes} ${minutes === 1 ? 'minute' : 'minutes'} ago`;
  }
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    return `last seen ${hours} ${hours === 1 ? 'hour' : 'hours'} ago`;
  }
  const days = Math.floor(hours / 24);
  return `last seen ${days} ${days === 1 ? 'day' : 'days'} ago`;
}

export function machineIcon(platform: string | null | undefined): 'laptop' | 'desk' {
  return String(platform ?? '').toLowerCase() === 'darwin' ? 'laptop' : 'desk';
}

function sameAgentRow(a: AgentRowModel, b: AgentRowModel): boolean {
  if (a === b) return true;
  return (
    a.address === b.address &&
    a.name === b.name &&
    a.status === b.status &&
    a.helper === b.helper &&
    a.depth === b.depth
  );
}

export function sameTabModel(a: TabModel, b: TabModel): boolean {
  if (a === b) return true;
  if (a.id !== b.id || a.name !== b.name || a.agents.length !== b.agents.length) return false;
  for (let index = 0; index < a.agents.length; index += 1) {
    if (!sameAgentRow(a.agents[index], b.agents[index])) return false;
  }
  return true;
}

export function sameSpaceModel(a: SpaceModel, b: SpaceModel): boolean {
  if (a === b) return true;
  if (
    a.id !== b.id ||
    a.name !== b.name ||
    a.folder !== b.folder ||
    a.color !== b.color ||
    a.tabs.length !== b.tabs.length
  ) {
    return false;
  }
  for (let index = 0; index < a.tabs.length; index += 1) {
    if (!sameTabModel(a.tabs[index], b.tabs[index])) return false;
  }
  return true;
}

export function sameAgent(a: AgentRowModel, b: AgentRowModel): boolean {
  return sameAgentRow(a, b);
}

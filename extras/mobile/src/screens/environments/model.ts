import type { Callout } from '../../core/callouts.ts';
import type { State } from '../../core/protocol.ts';
import type { UsageMeter } from '../../core/usage.ts';
import {
  buildSpaces,
  type AgentRowModel,
  type AgentStatus,
  type SpaceModel,
} from '../spaces/model.ts';
import {
  ageText,
  limitLabel,
  meterTitle,
  resetLabel,
  toolIcon,
} from '../usage/format.ts';

// The statuses the Environments dots use. They follow the same colours as the
// home screen: blocked is needs, an errored terminal is stalled, done is read,
// working is running, and anything with an open decision is needs.
export type DisplayStatus = 'needs' | 'stalled' | 'read' | 'running' | 'idle';

const STATUS_ORDER: readonly DisplayStatus[] = [
  'needs',
  'stalled',
  'read',
  'running',
  'idle',
];

export interface EnvironmentAgent {
  address: string;
  name: string;
  status: DisplayStatus;
  message: string;
  helper: boolean;
  depth: number;
}

export interface EnvironmentSpace {
  id: string;
  name: string;
  color: string | null;
  agents: EnvironmentAgent[];
}

function isOpenDecision(callout: Callout): boolean {
  return callout.kind === 'decision' && !callout.closed_at;
}

function isUnreadNote(callout: Callout): boolean {
  return callout.kind === 'note' && !callout.read_at;
}

function displayStatus(
  base: AgentStatus,
  openDecision: boolean,
  terminalError: boolean,
): DisplayStatus {
  if (openDecision) return 'needs';
  if (terminalError) return 'stalled';
  if (base === 'blocked') return 'needs';
  if (base === 'working') return 'running';
  if (base === 'done') return 'read';
  return 'idle';
}

interface IndexedAgent extends EnvironmentAgent {
  order: number;
}

function spaceAgents(
  space: SpaceModel,
  terminals: Map<string, NonNullable<State['terminals']>[number]>,
  openDecisions: Set<string>,
): EnvironmentAgent[] {
  const rows: IndexedAgent[] = [];
  let order = 0;
  for (const tab of space.tabs) {
    for (const agent of tab.agents as AgentRowModel[]) {
      const terminal = terminals.get(agent.address);
      rows.push({
        address: agent.address,
        name: agent.name,
        status: displayStatus(
          agent.status,
          openDecisions.has(agent.address),
          terminal?.status === 'error',
        ),
        message: terminal?.message ?? '',
        helper: agent.helper,
        depth: agent.depth,
        order,
      });
      order += 1;
    }
  }
  rows.sort(
    (a, b) =>
      STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status) || a.order - b.order,
  );
  return rows.map(({ order: _order, ...agent }) => agent);
}

export function buildEnvironmentSpaces(
  state: State | null,
  callouts: Callout[],
): EnvironmentSpace[] {
  if (!state) return [];
  const terminals = new Map(
    (Array.isArray(state.terminals) ? state.terminals : []).map((terminal) => [
      terminal.address,
      terminal,
    ]),
  );
  const openDecisions = new Set(
    callouts.filter(isOpenDecision).map((callout) => callout.agent),
  );
  return buildSpaces(state).map((space) => ({
    id: space.id,
    name: space.name,
    color: space.color,
    agents: spaceAgents(space, terminals, openDecisions),
  }));
}

export function countAgents(spaces: EnvironmentSpace[]): number {
  return spaces.reduce((total, space) => total + space.agents.length, 0);
}

export function machineSummary(online: boolean, spaces: number, agents: number): string {
  return online ? `Online · ${agents} agents in ${spaces} spaces` : `${spaces} spaces`;
}

export function spacesSummary(online: boolean, spaces: number, agents: number): string {
  return online ? `${spaces} spaces, ${agents} agents` : `${spaces} spaces`;
}

export interface EnvironmentUsageLimit {
  key: string;
  label: string;
  percent: number;
  reset: string | null;
}

export interface EnvironmentUsageAccount {
  key: string;
  program: string;
  title: string;
  read: string;
  limits: EnvironmentUsageLimit[];
}

export interface EnvironmentUsage {
  summary: string;
  accounts: EnvironmentUsageAccount[];
}

function clampPercent(left: number): number {
  if (typeof left !== 'number' || !Number.isFinite(left)) return 0;
  return Math.max(0, Math.min(100, Math.round(left)));
}

export function buildMachineUsage(
  meters: UsageMeter[],
  machineId: string,
  now: number,
): EnvironmentUsage | null {
  const mine = meters.filter((meter) =>
    meter.machines.some((machine) => machine.id === machineId),
  );
  let lowest: { title: string; label: string; percent: number } | null = null;
  for (const meter of mine) {
    const title = meterTitle(meter);
    for (const limit of meter.limits) {
      const percent = clampPercent(limit.left);
      if (!lowest || percent < lowest.percent) {
        lowest = { title, label: limitLabel(limit.name), percent };
      }
    }
  }
  if (!lowest) return null;
  const suffix = lowest.label === 'Fable' ? 'for Fable' : lowest.label.toLowerCase();
  const summary = `${lowest.title} has ${lowest.percent}% left ${suffix}`;
  const accounts: EnvironmentUsageAccount[] = mine.map((meter) => {
    const age = ageText(meter.at, now);
    return {
      key: meter.key,
      program: toolIcon(meter.tool),
      title: meterTitle(meter),
      read: age ? `Read ${age}` : '',
      limits: meter.limits.map((limit, index) => ({
        key: `${meter.key}:${index}:${limit.name}`,
        label: limitLabel(limit.name),
        percent: clampPercent(limit.left),
        reset: resetLabel(limit.resets_at, now),
      })),
    };
  });
  return { summary, accounts };
}

export function calloutsSummary(callouts: Callout[]): string {
  const decisions = callouts.filter(isOpenDecision).length;
  const notes = callouts.filter(isUnreadNote).length;
  if (decisions === 0 && notes === 0) return 'Nothing waiting on you';
  const parts: string[] = [];
  if (decisions > 0) {
    parts.push(`${decisions} open decision${decisions > 1 ? 's' : ''}`);
  }
  if (notes > 0) {
    parts.push(`${notes} unread note${notes > 1 ? 's' : ''}`);
  }
  return parts.join(', ');
}

export function orderedCallouts(callouts: Callout[]): Callout[] {
  const pending = (callout: Callout): boolean =>
    isOpenDecision(callout) || isUnreadNote(callout);
  return [...callouts.filter(pending), ...callouts.filter((callout) => !pending(callout))];
}

import type { CalloutsSnapshot } from '../../core/callouts.ts';
import type { InboxSnapshot, InboxStatus, InboxSubCard } from '../../core/inbox.ts';
import { rd } from '../../ui/tokens.ts';
import { agentKey, lookupAgent, type AgentIndex, type AgentView } from '../callouts/agents.ts';
import { buildCalloutLanes, joinNames, type CalloutItem } from '../callouts/lanes.ts';
import type { DisplayStatus } from '../environments/model.ts';

export type HomeSectionKey = 'needs' | 'finished' | 'working' | 'idle';

export interface HomeSectionInfo {
  key: HomeSectionKey;
  title: string;
  color: string;
  /** The lane header's count colour; Idle uses the muted colour as the mock does. */
  countColor: string;
}

export const HOME_SECTIONS: readonly HomeSectionInfo[] = [
  { key: 'needs', title: 'Needs you', color: rd.needs, countColor: rd.needs },
  { key: 'finished', title: 'Finished', color: rd.read, countColor: rd.read },
  { key: 'working', title: 'Working', color: rd.running, countColor: rd.running },
  { key: 'idle', title: 'Idle', color: rd.idle, countColor: rd.muted },
] as const;

/** The row that leads Needs you while decisions are open. It opens the Callouts page. */
export interface CalloutsLink {
  title: string;
  subtitle: string;
}

/** A helper (subagent) listed under its lead. Tapping it opens the helper's own terminal. */
export interface HomeHelper {
  key: string;
  environment: string;
  address: string;
  status: DisplayStatus;
  name: string;
  message: string | null;
}

/** How many helpers show under a lead before "+N more". */
export const HELPERS_SHOWN = 3;

export interface HomeData {
  link: CalloutsLink | null;
  needs: AgentView[];
  finished: AgentView[];
  working: AgentView[];
  idle: AgentView[];
  /** Each lead's helpers in the card's order, keyed by the lead's AgentView key. */
  helpers: ReadonlyMap<string, HomeHelper[]>;
  /** The tool label on each agent's card, keyed by the lead's AgentView key. */
  tools: ReadonlyMap<string, string>;
  /** How many open Callouts decisions wait on each agent, keyed by its AgentView key. */
  openDecisions: ReadonlyMap<string, number>;
  counts: Record<HomeSectionKey, number>;
}

/** The dot colour a helper gets, matching the agents lanes. */
function helperStatus(status: InboxStatus): DisplayStatus {
  if (status === 'blocked') return 'needs';
  if (status === 'stalled') return 'stalled';
  if (status === 'working') return 'running';
  return 'idle';
}

function toHelper(sub: InboxSubCard): HomeHelper {
  return {
    key: sub.key,
    environment: sub.environment,
    address: sub.address,
    status: helperStatus(sub.status),
    name: sub.name || sub.address,
    message: sub.message || null,
  };
}

/** The helpers to draw and the label of the row that expands or collapses the rest. */
export function visibleHelpers(
  helpers: readonly HomeHelper[],
  expanded: boolean,
): { shown: HomeHelper[]; moreLabel: string | null } {
  const hidden = Math.max(0, helpers.length - HELPERS_SHOWN);
  return {
    shown: expanded ? [...helpers] : helpers.slice(0, HELPERS_SHOWN),
    moreLabel: hidden > 0 ? (expanded ? 'Show fewer' : `+${hidden} more`) : null,
  };
}

/** The link row's text, from the open decisions newest first on the chosen machine. */
export function calloutsLink(
  callouts: CalloutsSnapshot,
  agents: AgentIndex,
  machineId: string | null = null,
): CalloutsLink | null {
  const open: CalloutItem[] = buildCalloutLanes(callouts, machineId).decisions;
  if (open.length === 0) return null;
  const names: string[] = [];
  const seen = new Set<string>();
  for (const item of open) {
    const key = agentKey(item.machineId, item.callout.agent);
    if (seen.has(key)) continue;
    seen.add(key);
    names.push(lookupAgent(agents, item.machineId, item.callout.agent, item.machineName).title);
  }
  const plural = open.length > 1;
  return {
    title: `${open.length} decision${plural ? 's' : ''} in Callouts`,
    subtitle: `${joinNames(names)} ${names.length > 1 ? 'are' : 'is'} waiting on your answer${plural ? 's' : ''}`,
  };
}

/** Open decisions per agent, keyed by the agent's AgentView key. */
function openDecisionCounts(open: readonly CalloutItem[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const item of open) {
    const key = agentKey(item.machineId, item.callout.agent);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

export function buildHomeData(
  inbox: InboxSnapshot,
  callouts: CalloutsSnapshot,
  agents: AgentIndex,
  machineId: string | null = null,
): HomeData {
  const needs: AgentView[] = [];
  const finished: AgentView[] = [];
  const working: AgentView[] = [];
  const idle: AgentView[] = [];
  const helpers = new Map<string, HomeHelper[]>();
  const tools = new Map<string, string>();
  const seen = new Set<string>();

  const open = buildCalloutLanes(callouts, machineId).decisions;
  const openCounts = openDecisionCounts(open);

  for (const section of inbox.sections) {
    for (const card of section.cards) {
      if (machineId !== null && card.environment !== machineId) continue;
      const key = agentKey(card.environment, card.address);
      if (seen.has(key)) continue;
      seen.add(key);
      const agent =
        agents.get(key) ?? lookupAgent(agents, card.environment, card.address, card.environmentName);
      if (card.subs.length > 0) helpers.set(agent.key, card.subs.map(toHelper));
      tools.set(agent.key, card.tool);
      const lifted =
        (openCounts.get(key) ?? 0) > 0 ||
        card.status === 'blocked' ||
        card.status === 'stalled';
      if (lifted) needs.push(agent);
      else if (card.status === 'done') finished.push(agent);
      else if (card.status === 'working') working.push(agent);
      else if (card.status === 'idle') idle.push(agent);
    }
  }

  return {
    link: calloutsLink(callouts, agents, machineId),
    needs,
    finished,
    working,
    idle,
    helpers,
    tools,
    openDecisions: openCounts,
    counts: {
      needs: needs.length,
      finished: finished.length,
      working: working.length,
      idle: idle.length,
    },
  };
}

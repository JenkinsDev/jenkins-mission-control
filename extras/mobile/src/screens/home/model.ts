import type { CalloutsSnapshot } from '../../core/callouts.ts';
import type { InboxSnapshot, InboxStatus, InboxSubCard } from '../../core/inbox.ts';
import { rd } from '../../ui/tokens.ts';
import { agentKey, lookupAgent, type AgentIndex, type AgentView } from '../callouts/agents.ts';
import { buildCalloutLanes, joinNames, type CalloutItem } from '../callouts/lanes.ts';
import type { DisplayStatus } from '../environments/model.ts';

export type HomeSectionKey = 'needs' | 'stalled' | 'read' | 'running';

export interface HomeSectionInfo {
  key: HomeSectionKey;
  title: string;
  label: string;
  color: string;
  ring: boolean;
}

export const HOME_SECTIONS: readonly HomeSectionInfo[] = [
  { key: 'needs', title: 'Needs you', label: 'You', color: rd.needs, ring: false },
  { key: 'stalled', title: 'Stalled', label: 'Stalled', color: rd.stalled, ring: false },
  { key: 'read', title: 'To read', label: 'To read', color: rd.read, ring: false },
  { key: 'running', title: 'Running', label: 'Running', color: rd.running, ring: true },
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
  waiting: AgentView[];
  stalled: AgentView[];
  readAgents: AgentView[];
  running: AgentView[];
  /** Each lead's helpers in the card's order, keyed by the lead's AgentView key. */
  helpers: ReadonlyMap<string, HomeHelper[]>;
  counts: Record<HomeSectionKey, number>;
}

/** The dot colour a helper gets, matching the Agents tab lanes. */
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

/** The link row's text, from the open decisions newest first. */
export function calloutsLink(
  callouts: CalloutsSnapshot,
  agents: AgentIndex,
): CalloutsLink | null {
  const open: CalloutItem[] = buildCalloutLanes(callouts).decisions;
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

export function buildHomeData(
  inbox: InboxSnapshot,
  callouts: CalloutsSnapshot,
  agents: AgentIndex,
): HomeData {
  const waiting: AgentView[] = [];
  const stalled: AgentView[] = [];
  const readAgents: AgentView[] = [];
  const running: AgentView[] = [];
  const helpers = new Map<string, HomeHelper[]>();
  const seen = new Set<string>();

  for (const section of inbox.sections) {
    for (const card of section.cards) {
      const key = agentKey(card.environment, card.address);
      if (seen.has(key)) continue;
      seen.add(key);
      const agent =
        agents.get(key) ?? lookupAgent(agents, card.environment, card.address, card.environmentName);
      if (card.subs.length > 0) helpers.set(agent.key, card.subs.map(toHelper));
      if (card.status === 'blocked') waiting.push(agent);
      else if (card.status === 'stalled') stalled.push(agent);
      else if (card.status === 'done') readAgents.push(agent);
      else if (card.status === 'working') running.push(agent);
    }
  }

  return {
    link: calloutsLink(callouts, agents),
    waiting,
    stalled,
    readAgents,
    running,
    helpers,
    counts: {
      needs: waiting.length,
      stalled: stalled.length,
      read: readAgents.length,
      running: running.length,
    },
  };
}

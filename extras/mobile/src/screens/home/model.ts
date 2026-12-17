import type { Callout, CalloutsSnapshot } from '../../core/callouts.ts';
import type { InboxSnapshot } from '../../core/inbox.ts';
import { rd } from '../../ui';
import { agentKey, lookupAgent, type AgentIndex, type AgentView } from '../callouts/useAgents.ts';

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

/**
 * A lane's share of the colour bar. The square root keeps a busy lane from
 * squeezing the others, and an empty lane keeps half a share so it can still be tapped.
 * Counts 1, 0, 4 and 1 give the mock's 1, 0.5, 2 and 1.
 */
export function laneFlex(count: number): number {
  return Math.max(0.5, Math.sqrt(Math.max(0, count)));
}

export interface HomeDecisionItem {
  machineId: string;
  machineName: string;
  online: boolean;
  callout: Callout;
  agent: AgentView;
}

export interface HomeNoteItem {
  machineId: string;
  machineName: string;
  online: boolean;
  callout: Callout;
  agent: AgentView;
}

export interface HomeData {
  decisions: HomeDecisionItem[];
  waiting: AgentView[];
  stalled: AgentView[];
  notes: HomeNoteItem[];
  readAgents: AgentView[];
  running: AgentView[];
  counts: Record<HomeSectionKey, number>;
}

export function buildHomeData(
  inbox: InboxSnapshot,
  callouts: CalloutsSnapshot,
  agents: AgentIndex,
): HomeData {
  const cards = new Map<string, InboxSnapshot['sections'][number]['cards'][number]>();
  for (const section of inbox.sections) {
    for (const card of section.cards) {
      cards.set(agentKey(card.environment, card.address), card);
    }
  }

  const open: HomeDecisionItem[] = [];
  for (const machine of callouts.machines) {
    for (const callout of machine.callouts) {
      if (callout.kind !== 'decision' || callout.closed_at !== null) continue;
      open.push({
        machineId: machine.machineId,
        machineName: machine.machineName,
        online: machine.online,
        callout,
        agent: lookupAgent(agents, machine.machineId, callout.agent, machine.machineName),
      });
    }
  }
  open.sort(
    (a, b) =>
      b.callout.created_at - a.callout.created_at ||
      b.callout.id - a.callout.id ||
      a.machineId.localeCompare(b.machineId),
  );

  const decisionGroups = new Map<string, HomeDecisionItem[]>();
  for (const item of open) {
    const key = agentKey(item.machineId, item.callout.agent);
    const group = decisionGroups.get(key);
    if (group) group.push(item);
    else decisionGroups.set(key, [item]);
  }
  const decisions: HomeDecisionItem[] = [];
  for (const group of decisionGroups.values()) {
    for (const item of group) decisions.push(item);
  }
  const decisionKeys = new Set(decisionGroups.keys());

  const notes: HomeNoteItem[] = [];
  for (const machine of callouts.machines) {
    for (const callout of machine.callouts) {
      if (callout.kind !== 'note' || callout.read_at !== null) continue;
      notes.push({
        machineId: machine.machineId,
        machineName: machine.machineName,
        online: machine.online,
        callout,
        agent: lookupAgent(agents, machine.machineId, callout.agent, machine.machineName),
      });
    }
  }

  const waiting: AgentView[] = [];
  const stalled: AgentView[] = [];
  const readAgents: AgentView[] = [];
  const running: AgentView[] = [];
  const needsKeys = new Set(decisionKeys);

  for (const [key, card] of cards) {
    if (decisionKeys.has(key)) continue;
    const agent = agents.get(key) ?? lookupAgent(agents, card.environment, card.address, card.environmentName);
    if (card.status === 'blocked') {
      waiting.push(agent);
      needsKeys.add(key);
    } else if (card.status === 'stalled') {
      stalled.push(agent);
    } else if (card.status === 'done') {
      readAgents.push(agent);
    } else if (card.status === 'working') {
      running.push(agent);
    }
  }

  return {
    decisions,
    waiting,
    stalled,
    notes,
    readAgents,
    running,
    counts: {
      needs: needsKeys.size,
      stalled: stalled.length,
      read: readAgents.length + notes.length,
      running: running.length,
    },
  };
}

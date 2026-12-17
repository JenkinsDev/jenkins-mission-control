import { useMemo } from 'react';

import { useCore, useInbox } from '../../app/hooks.ts';
import type { InboxCard, Space } from '../../core/index.ts';
import { resolveSpaceColor } from '../../ui';
import { agentKey, lookupAgent, type AgentIndex, type AgentView } from './agents.ts';

export { agentKey, lookupAgent };
export type { AgentIndex, AgentView };

function programOf(card: InboxCard): string | null {
  const terminal = card.terminal.program;
  if (typeof terminal === 'string' && terminal.trim()) return terminal.trim();
  const tool = card.tool.split(' \u00b7 ')[0]?.trim();
  return tool || null;
}

export function buildAgentIndex(
  cards: InboxCard[],
  spacesByMachine: Map<string, Map<string, Space>>,
): AgentIndex {
  const index: AgentIndex = new Map();
  for (const card of cards) {
    const spaces = spacesByMachine.get(card.environment);
    const space = card.spaceId && spaces ? spaces.get(card.spaceId) : undefined;
    const spaceName = space?.name ?? card.spaceName ?? '';
    const view: AgentView = {
      key: agentKey(card.environment, card.address),
      machineId: card.environment,
      machineName: card.environmentName,
      address: card.address,
      present: true,
      title: card.name || card.title || card.address,
      program: programOf(card),
      spaceId: card.spaceId,
      spaceName,
      spaceColor: resolveSpaceColor(space?.color),
      status: card.status,
      message: card.message,
      since: card.since,
      tabName: card.tabName,
      offline: card.offline,
    };
    index.set(view.key, view);
  }
  return index;
}

export function useAgentIndex(): AgentIndex {
  const inbox = useInbox();
  const core = useCore();
  return useMemo(() => {
    const cards = inbox.sections.flatMap((section) => section.cards);
    const spacesByMachine = new Map<string, Map<string, Space>>();
    for (const machine of inbox.machines) {
      const spaces = core.connection(machine.id)?.getSnapshot().state?.spaces ?? [];
      spacesByMachine.set(machine.id, new Map(spaces.map((space) => [space.id, space])));
    }
    return buildAgentIndex(cards, spacesByMachine);
  }, [core, inbox]);
}

export function useCalloutAgent(
  machineId: string,
  address: string,
  machineName = '',
): AgentView {
  const index = useAgentIndex();
  return useMemo(
    () => lookupAgent(index, machineId, address, machineName),
    [address, index, machineId, machineName],
  );
}

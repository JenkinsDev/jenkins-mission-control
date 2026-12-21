import { useCallback, useMemo, useState, type ReactNode } from 'react';

import { useCallouts, useInbox } from '../../app/hooks.ts';
import { useNav } from '../../app/routes.ts';
import { useShell } from '../../app/shell.ts';
import { IconButton, rd } from '../../ui';
import { LanesPage, type LanesPageLane } from '../../ui/LanesPage.tsx';
import { useAgentIndex } from '../callouts/useAgents.ts';
import { useNow } from '../callouts/useNow.ts';
import { MachineButton } from '../machines/MachineFilter.tsx';
import { useMachineSelection } from '../machines/selection.ts';
import {
  AgentCard,
  CalloutsLinkRow,
  EmptyCard,
} from './HomeCards.tsx';
import {
  HOME_SECTIONS,
  buildHomeData,
  type HomeSectionKey,
} from './model.ts';

export function HomeScreen() {
  const shell = useShell();
  const nav = useNav();
  const inbox = useInbox();
  const callouts = useCallouts();
  const agents = useAgentIndex();
  const { machines, choice, kinds, choose } = useMachineSelection();
  const now = useNow();
  const data = useMemo(
    () => buildHomeData(inbox, callouts, agents, choice),
    [agents, callouts, choice, inbox],
  );

  const openAgent = useCallback(
    (machineId: string, address: string) => {
      nav.agent({ environment: machineId, terminal: address });
    },
    [nav],
  );

  // Leads whose helper list is open past the first three, by AgentView key.
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set());
  const toggleHelpers = useCallback((key: string) => {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  const cardsFor = (
    agentsInLane: typeof data.needs,
    lane: HomeSectionKey,
    emptyText: string,
  ): ReactNode =>
    agentsInLane.length > 0 ? (
      agentsInLane.map((agent) => (
        <AgentCard
          key={agent.key}
          agent={agent}
          lane={lane}
          machineKind={kinds.get(agent.machineId)}
          tool={data.tools.get(agent.key) ?? ''}
          openDecisions={data.openDecisions.get(agent.key) ?? 0}
          now={now}
          onPress={() => openAgent(agent.machineId, agent.address)}
          helpers={data.helpers.get(agent.key) ?? []}
          expanded={expanded.has(agent.key)}
          onToggleHelpers={() => toggleHelpers(agent.key)}
          onOpenHelper={(helper) => openAgent(helper.environment, helper.address)}
        />
      ))
    ) : (
      <EmptyCard text={emptyText} />
    );

  const contents: Record<HomeSectionKey, ReactNode> = {
    needs: (
      <>
        {data.link ? (
          <CalloutsLinkRow link={data.link} onPress={() => shell.goTo(1)} />
        ) : null}
        {cardsFor(data.needs, 'needs', 'Nothing here.')}
      </>
    ),
    finished: cardsFor(data.finished, 'finished', 'Nothing here.'),
    working: cardsFor(data.working, 'working', 'Nothing here.'),
    idle: cardsFor(data.idle, 'idle', 'No idle agents.'),
  };

  const lanes: LanesPageLane[] = HOME_SECTIONS.map((section) => ({
    key: section.key,
    title: section.title,
    color: section.color,
    count: data.counts[section.key],
    largeCount: true,
    countColor: section.countColor,
    content: contents[section.key],
  }));
  const labels = HOME_SECTIONS.map((section) => ({
    key: section.key,
    count: data.counts[section.key],
    text: section.title.toLowerCase(),
  })).filter((entry) => entry.count > 0);

  return (
    <LanesPage
      title="Agents"
      lanes={lanes}
      labels={labels}
      // Pulling left from Idle moves to Callouts.
      onPullPastEnd={() => shell.goTo(1)}
      scrollY={shell.homeScrollY}
      actions={
        <>
          <MachineButton machines={machines} choice={choice} onChoose={choose} />
          <IconButton icon="settings" label="Settings" onPress={() => nav.settings()} color={rd.muted} />
        </>
      }
    />
  );
}

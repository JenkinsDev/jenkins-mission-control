import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { useCallouts, useInbox } from '../../app/hooks.ts';
import { useNav } from '../../app/routes.ts';
import { useShell } from '../../app/shell.ts';
import { IconButton, rd, rdRadii } from '../../ui';
import { LanesPage, type LanesPageLane } from '../../ui/LanesPage.tsx';
import { useAgentIndex } from '../callouts/useAgents.ts';
import { useNow } from '../callouts/useNow.ts';
import {
  CalloutsLinkRow,
  EmptyCard,
  HelperList,
  ReadAgentRow,
  RunningRow,
  StalledRow,
  WaitingCard,
  type RenderHelpers,
} from './HomeCards.tsx';
import { HOME_SECTIONS, buildHomeData } from './model.ts';

export function HomeScreen() {
  const shell = useShell();
  const nav = useNav();
  const inbox = useInbox();
  const callouts = useCallouts();
  const agents = useAgentIndex();
  const now = useNow();
  const data = useMemo(
    () => buildHomeData(inbox, callouts, agents),
    [agents, callouts, inbox],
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

  const renderHelpers: RenderHelpers = (agent, indent) => {
    const helpers = data.helpers.get(agent.key);
    if (!helpers) return null;
    return (
      <HelperList
        helpers={helpers}
        expanded={expanded.has(agent.key)}
        indent={indent}
        onToggle={() => toggleHelpers(agent.key)}
        onOpen={(helper) => openAgent(helper.environment, helper.address)}
      />
    );
  };

  const needs: ReactNode = (
    <>
      {data.link ? (
        <CalloutsLinkRow link={data.link} onPress={() => shell.goTo(1)} />
      ) : null}
      {data.waiting.length > 0 ? (
        data.waiting.map((agent) => (
          <WaitingCard
            key={agent.key}
            agent={agent}
            now={now}
            onPress={() => openAgent(agent.machineId, agent.address)}
            renderHelpers={renderHelpers}
          />
        ))
      ) : (
        <EmptyCard text="No agent is blocked." />
      )}
    </>
  );

  const contents: ReactNode[] = [
    needs,
    data.stalled.length > 0 ? (
      <View style={styles.card}>
        {data.stalled.map((agent, index) => (
          <StalledRow
            key={agent.key}
            agent={agent}
            first={index === 0}
            now={now}
            onPress={() => openAgent(agent.machineId, agent.address)}
            renderHelpers={renderHelpers}
          />
        ))}
      </View>
    ) : (
      <EmptyCard text="Nothing has stalled." />
    ),
    data.readAgents.length > 0 ? (
      <View style={styles.card}>
        {data.readAgents.map((agent, index) => (
          <ReadAgentRow
            key={agent.key}
            agent={agent}
            first={index === 0}
            now={now}
            onPress={() => openAgent(agent.machineId, agent.address)}
            renderHelpers={renderHelpers}
          />
        ))}
      </View>
    ) : (
      <EmptyCard text="Nothing new to read." />
    ),
    data.running.length > 0 ? (
      <View style={styles.card}>
        {data.running.map((agent, index) => (
          <RunningRow
            key={agent.key}
            agent={agent}
            first={index === 0}
            onPress={() => openAgent(agent.machineId, agent.address)}
            renderHelpers={renderHelpers}
          />
        ))}
      </View>
    ) : (
      <EmptyCard text="No agents are working." />
    ),
  ];

  const lanes: LanesPageLane[] = HOME_SECTIONS.map((section, index) => ({
    key: section.key,
    title: section.title,
    color: section.color,
    count: data.counts[section.key],
    content: contents[index],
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
      // Pulling left from Running moves to Callouts.
      onPullPastEnd={() => shell.goTo(1)}
      scrollY={shell.homeScrollY}
      actions={
        <IconButton icon="settings" label="Settings" onPress={() => nav.settings()} color={rd.muted} />
      }
    />
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: rdRadii.card,
    backgroundColor: rd.card,
    overflow: 'hidden',
  },
});

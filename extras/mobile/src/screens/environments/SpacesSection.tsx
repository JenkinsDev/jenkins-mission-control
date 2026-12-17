import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { fontFamilies, rd, resolveSpaceColor } from '../../ui';
import { Collapsible } from './Collapsible';
import { StatusDot } from './StatusDot';
import type { DisplayStatus, EnvironmentAgent, EnvironmentSpace } from './model';
import { spacesSummary } from './model';
import { UWrap } from './UWrap';

interface LegendItem {
  status: DisplayStatus;
  label: string;
}

const LEGEND: readonly LegendItem[] = [
  { status: 'needs', label: 'You' },
  { status: 'stalled', label: 'Stalled' },
  { status: 'read', label: 'To read' },
  { status: 'running', label: 'Running' },
];

function SpaceLegend() {
  return (
    <View style={styles.legend}>
      {LEGEND.map((item) => (
        <View key={item.status} style={styles.legendItem}>
          <StatusDot status={item.status} />
          <Text style={styles.legendLabel}>{item.label}</Text>
        </View>
      ))}
    </View>
  );
}

function AgentDots({ agents }: { agents: EnvironmentAgent[] }) {
  return (
    <View style={styles.agdots}>
      {agents.map((agent) => (
        <StatusDot key={agent.address} status={agent.status} />
      ))}
    </View>
  );
}

interface AgentPaneProps {
  machineId: string;
  agent: EnvironmentAgent;
  onOpenAgent: (environment: string, address: string) => void;
}

function AgentPane({ machineId, agent, onOpenAgent }: AgentPaneProps) {
  return (
    <Pressable
      style={styles.pane}
      onPress={() => onOpenAgent(machineId, agent.address)}
      accessibilityRole="button"
      accessibilityLabel={agent.name}
    >
      <StatusDot status={agent.status} style={styles.paneDot} />
      <View style={styles.paneTx}>
        <Text style={styles.paneName}>{agent.name}</Text>
        {agent.message ? (
          <Text style={styles.paneMsg}>{agent.message}</Text>
        ) : (
          <View style={styles.paneMsgGap} />
        )}
      </View>
    </Pressable>
  );
}

interface SpaceRowProps {
  machineId: string;
  space: EnvironmentSpace;
  online: boolean;
  first: boolean;
  open: boolean;
  onToggle: (id: string) => void;
  onOpenAgent: (environment: string, address: string) => void;
}

function SpaceRow({
  machineId,
  space,
  online,
  first,
  open,
  onToggle,
  onOpenAgent,
}: SpaceRowProps) {
  const color = resolveSpaceColor(space.color);
  return (
    <View style={[!first && styles.slwDivider, open ? styles.slwOpen : null]}>
      <Pressable
        style={styles.sl}
        onPress={() => onToggle(space.id)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={space.name}
      >
        <View style={[styles.edge, { backgroundColor: color }]} />
        <View style={styles.slTx}>
          <Text style={styles.slName}>{space.name}</Text>
          {online ? (
            space.agents.length > 0 ? (
              <AgentDots agents={space.agents} />
            ) : (
              <Text style={styles.quiet}>No agents</Text>
            )
          ) : null}
        </View>
      </Pressable>
      <Collapsible open={open}>
        <View style={styles.envpanel}>
          <View style={styles.panel}>
            {online ? (
              space.agents.length > 0 ? (
                space.agents.map((agent) => (
                  <AgentPane
                    key={agent.address}
                    machineId={machineId}
                    agent={agent}
                    onOpenAgent={onOpenAgent}
                  />
                ))
              ) : (
                <View style={styles.pane}>
                  <View style={styles.paneTx}>
                    <Text style={[styles.paneName, styles.emptyName]}>No agents</Text>
                  </View>
                </View>
              )
            ) : null}
          </View>
        </View>
      </Collapsible>
    </View>
  );
}

export interface SpacesSectionProps {
  machineId: string;
  spaces: EnvironmentSpace[];
  online: boolean;
  agents: number;
  divider: boolean;
  onOpenAgent: (environment: string, address: string) => void;
}

export function SpacesSection({
  machineId,
  spaces,
  online,
  agents,
  divider,
  onOpenAgent,
}: SpacesSectionProps) {
  const [open, setOpen] = useState(true);
  const [openSpaces, setOpenSpaces] = useState<ReadonlySet<string>>(() => new Set());

  const toggleSpace = useCallback((id: string) => {
    setOpenSpaces((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  return (
    <UWrap
      label="Spaces"
      meta={spacesSummary(online, spaces.length, agents)}
      open={open}
      onToggle={() => setOpen((value) => !value)}
      divider={divider}
    >
      <View style={styles.spaceList}>
        {spaces.map((space, index) => (
          <SpaceRow
            key={space.id}
            machineId={machineId}
            space={space}
            online={online}
            first={index === 0}
            open={openSpaces.has(space.id)}
            onToggle={toggleSpace}
            onOpenAgent={onOpenAgent}
          />
        ))}
      </View>
      {online ? <SpaceLegend /> : null}
    </UWrap>
  );
}

const styles = StyleSheet.create({
  spaceList: {
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.04)',
  },
  slwDivider: {
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.07)',
  },
  slwOpen: {
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
  },
  sl: {
    flexDirection: 'row',
    gap: 12,
    paddingVertical: 10,
    paddingHorizontal: 16,
  },
  edge: {
    width: 4,
    borderRadius: 2,
    flexShrink: 0,
  },
  slTx: {
    flex: 1,
    minWidth: 0,
  },
  slName: {
    fontFamily: fontFamilies.medium,
    fontSize: 15,
    lineHeight: 20,
    color: rd.text,
  },
  agdots: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
    marginTop: 6,
  },
  quiet: {
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    lineHeight: 17,
    color: rd.faint,
    marginTop: 3,
  },
  envpanel: {
    paddingLeft: 32,
    paddingRight: 12,
    paddingBottom: 12,
  },
  panel: {
    borderRadius: 10,
  },
  pane: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    paddingVertical: 11,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.055)',
    marginBottom: 6,
  },
  paneDot: {
    marginTop: 6,
  },
  paneTx: {
    flex: 1,
    minWidth: 0,
  },
  paneName: {
    fontFamily: fontFamilies.regular,
    fontSize: 14,
    lineHeight: 19,
    color: rd.text,
  },
  emptyName: {
    color: rd.dim,
  },
  paneMsg: {
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    lineHeight: 17,
    color: rd.dim,
    marginTop: 2,
  },
  paneMsgGap: {
    marginTop: 2,
  },
  legend: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    paddingTop: 10,
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.05)',
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  legendLabel: {
    fontFamily: fontFamilies.regular,
    fontSize: 11.5,
    lineHeight: 15,
    color: rd.dim,
  },
});

import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, spacing, typography } from '../../ui';
import { AgentRow } from './AgentRow';
import { sameTabModel, type TabModel } from './model';

export interface TabSectionProps {
  environment: string;
  spaceId: string;
  spaceName: string;
  tab: TabModel;
  disabled: boolean;
  onRenameTab: (
    environment: string,
    spaceId: string,
    spaceName: string,
    tab: TabModel,
  ) => void;
  onOpenAgent: (environment: string, address: string) => void;
}

function TabSectionImpl({
  environment,
  spaceId,
  spaceName,
  tab,
  disabled,
  onRenameTab,
  onOpenAgent,
}: TabSectionProps) {
  // Herdr names new tabs 1, 2, 3. Over a single agent that says nothing.
  const topLevel = tab.agents.filter((agent) => agent.depth === 0).length;
  const labelled = topLevel !== 1 || !/^\d+$/.test(tab.name);
  return (
    <View>
      {labelled ? <Pressable
        style={({ pressed }) => [
          styles.tabRow,
          !disabled && pressed ? styles.pressed : null,
        ]}
        onLongPress={
          disabled ? undefined : () => onRenameTab(environment, spaceId, spaceName, tab)
        }
        delayLongPress={400}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={`Tab ${tab.name}`}
        accessibilityHint={disabled ? undefined : 'Hold to rename tab'}
      >
        <Text style={styles.tabName}>{tab.name}</Text>
      </Pressable> : null}
      {tab.agents.length === 0 ? (
        <Text style={styles.noAgents}>No agents</Text>
      ) : (
        tab.agents.map((agent) => (
          <AgentRow
            key={agent.address}
            environment={environment}
            agent={agent}
            disabled={disabled}
            onOpenAgent={onOpenAgent}
          />
        ))
      )}
    </View>
  );
}

export const TabSection = memo(
  TabSectionImpl,
  (previous, next) =>
    previous.environment === next.environment &&
    previous.spaceId === next.spaceId &&
    previous.spaceName === next.spaceName &&
    previous.disabled === next.disabled &&
    previous.onRenameTab === next.onRenameTab &&
    previous.onOpenAgent === next.onOpenAgent &&
    sameTabModel(previous.tab, next.tab),
);

const styles = StyleSheet.create({
  tabRow: {
    minHeight: 32,
    justifyContent: 'flex-end',
    paddingHorizontal: spacing.x16,
    paddingVertical: 4,
  },
  tabName: {
    ...typography.smallMedium,
    color: colors.muted,
  },
  pressed: {
    opacity: 0.65,
  },
  noAgents: {
    ...typography.small,
    color: colors.dim,
    paddingLeft: 26,
    paddingRight: spacing.x16,
    paddingBottom: 8,
  },
});

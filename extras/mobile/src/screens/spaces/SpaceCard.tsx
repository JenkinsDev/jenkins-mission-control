import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { IconButton, Panel, SpaceMark, colors, spacing, typography } from '../../ui';
import { TabSection } from './TabSection';
import { sameSpaceModel, type SpaceModel, type TabModel } from './model';

export interface SpaceCardProps {
  environment: string;
  space: SpaceModel;
  disabled: boolean;
  onOpenMenu: (environment: string, space: SpaceModel) => void;
  onRenameSpace: (environment: string, space: SpaceModel) => void;
  onRenameTab: (
    environment: string,
    spaceId: string,
    spaceName: string,
    tab: TabModel,
  ) => void;
  onOpenAgent: (environment: string, address: string) => void;
}

function SpaceCardImpl({
  environment,
  space,
  disabled,
  onOpenMenu,
  onRenameSpace,
  onRenameTab,
  onOpenAgent,
}: SpaceCardProps) {
  // An empty tab that nobody named has nothing to show.
  const tabs = space.tabs.filter((tab) => tab.agents.length > 0 || !/^\d+$/.test(tab.name));
  const agentCount = space.tabs.reduce((total, tab) => total + tab.agents.length, 0);
  return (
    <Panel style={disabled ? styles.disabledPanel : undefined}>
      <View style={styles.header}>
        <Pressable
          style={({ pressed }) => [styles.headerMain, !disabled && pressed ? styles.pressed : null]}
          onLongPress={disabled ? undefined : () => onRenameSpace(environment, space)}
          delayLongPress={400}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel={`Space ${space.name}`}
          accessibilityHint={disabled ? undefined : 'Hold to rename space'}
        >
          <SpaceMark name={space.name} color={space.color} />
          <Text style={styles.name}>{space.name}</Text>
        </Pressable>
        {disabled ? (
          <Text style={styles.count}>
            {agentCount === 0 ? 'No agents' : `${agentCount} agent${agentCount === 1 ? '' : 's'}`}
          </Text>
        ) : (
          <IconButton
            icon="dots"
            label={`Actions for ${space.name}`}
            onPress={() => onOpenMenu(environment, space)}
            color={colors.dim}
          />
        )}
      </View>
      {tabs.length === 0 ? (
        <Text style={styles.noTabs}>No agents</Text>
      ) : (
        tabs.map((tab) => (
          <TabSection
            key={tab.id}
            environment={environment}
            spaceId={space.id}
            spaceName={space.name}
            tab={tab}
            disabled={disabled}
            onRenameTab={onRenameTab}
            onOpenAgent={onOpenAgent}
          />
        ))
      )}
      <View style={styles.bottomSpace} />
    </Panel>
  );
}

export const SpaceCard = memo(
  SpaceCardImpl,
  (previous, next) =>
    previous.environment === next.environment &&
    previous.disabled === next.disabled &&
    previous.onOpenMenu === next.onOpenMenu &&
    previous.onRenameSpace === next.onRenameSpace &&
    previous.onRenameTab === next.onRenameTab &&
    previous.onOpenAgent === next.onOpenAgent &&
    sameSpaceModel(previous.space, next.space),
);

const styles = StyleSheet.create({
  disabledPanel: {
    opacity: 0.6,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: spacing.x16,
    paddingRight: spacing.x4,
    paddingTop: 10,
    paddingBottom: 2,
    gap: spacing.x4,
  },
  headerMain: {
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x12,
    paddingVertical: 4,
  },
  name: {
    ...typography.label,
    flex: 1,
    minWidth: 0,
    color: colors.text,
  },
  count: {
    ...typography.small,
    color: colors.dim,
    paddingRight: spacing.x12,
  },
  pressed: {
    opacity: 0.65,
  },
  noTabs: {
    ...typography.small,
    color: colors.dim,
    paddingLeft: 58,
    paddingRight: spacing.x16,
    paddingBottom: 10,
  },
  bottomSpace: {
    height: 6,
  },
});

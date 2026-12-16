import { useMemo, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useConnection, useCore } from '../../app/hooks';
import { useNav } from '../../app/routes';
import type { EnvironmentRecord } from '../../core/environments.ts';
import { Empty, Icon, Panel, Skeleton, colors, spacing, typography } from '../../ui';
import { SpaceCard } from './SpaceCard';
import {
  buildSpaces,
  filterSpaces,
  lastSeenText,
  machineIcon,
  type SpaceModel,
  type TabModel,
} from './model';

export interface MachineGroupProps {
  machine: EnvironmentRecord;
  query: string;
  showName: boolean;
  now: number;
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

function capitalize(text: string): string {
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : text;
}

export function MachineGroup({
  machine,
  query,
  showName,
  now,
  onOpenMenu,
  onRenameSpace,
  onRenameTab,
  onOpenAgent,
}: MachineGroupProps) {
  const snapshot = useConnection(machine.id);
  const core = useCore();
  const nav = useNav();
  const status = snapshot?.status ?? 'connecting';
  const state = snapshot?.state ?? null;
  const seenAt = snapshot?.seenAt ?? null;
  const name = snapshot?.environment?.name || machine.name || machine.id;
  const platform = snapshot?.environment?.platform ?? state?.environment?.platform ?? null;
  const spaces = useMemo(() => filterSpaces(buildSpaces(state), query), [state, query]);

  const seen = lastSeenText(seenAt, now);
  let stateText: string | null = null;
  if (status === 'offline') stateText = seen ? `offline · ${seen}` : 'offline';
  else if (status === 'unauthorised') stateText = 'needs pairing again';
  else if (status === 'connecting' && state !== null) stateText = 'connecting';

  let content: ReactNode;
  if (status === 'unauthorised') {
    content = (
      <Panel>
        <Empty
          icon={machineIcon(platform)}
          title="Needs pairing again"
          message={`Pair ${name} again to see its spaces.`}
          actionLabel="Pair again"
          onAction={() => nav.pair()}
        />
      </Panel>
    );
  } else if (state === null) {
    if (status === 'offline') {
      content = (
        <Panel>
          <Empty
            icon={machineIcon(platform)}
            title={`${name} is offline`}
            message={seen ? `${capitalize(seen)}.` : "It isn't answering."}
            actionLabel="Try again"
            onAction={() => core.connection(machine.id)?.resume()}
          />
        </Panel>
      );
    } else {
      content = (
        <Panel>
          <View style={styles.skeletonBody}>
            <View style={styles.skeletonHeader}>
              <Skeleton width={30} height={30} />
              <Skeleton width={140} height={20} />
            </View>
            <Skeleton height={44} />
            <Skeleton height={44} />
          </View>
        </Panel>
      );
    }
  } else if (spaces.length === 0) {
    if (query.trim()) {
      content = <Text style={styles.noMatches}>No matches on this machine.</Text>;
    } else {
      const disabled = status !== 'online';
      content = (
        <Panel>
          <Empty
            icon="spaces"
            title="No spaces"
            message="Start an agent in New and its space appears here."
            actionLabel={disabled ? undefined : 'New agent'}
            onAction={disabled ? undefined : () => nav.newAgent({ environment: machine.id })}
          />
        </Panel>
      );
    }
  } else {
    const disabled = status !== 'online';
    content = spaces.map((space) => (
      <SpaceCard
        key={space.id}
        environment={machine.id}
        space={space}
        disabled={disabled}
        onOpenMenu={onOpenMenu}
        onRenameSpace={onRenameSpace}
        onRenameTab={onRenameTab}
        onOpenAgent={onOpenAgent}
      />
    ));
  }

  return (
    <View>
      {showName || stateText ? <View style={styles.machineHeader}>
        <Icon name={machineIcon(platform)} size={16} color={colors.muted} />
        <Text style={styles.machineName}>{name}</Text>
        {stateText ? <Text style={styles.machineState}>{stateText}</Text> : null}
      </View> : null}
      {content}
    </View>
  );
}

const styles = StyleSheet.create({
  machineHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.x8,
    paddingHorizontal: spacing.screenEdge,
    paddingBottom: 10,
    paddingTop: 4,
  },
  machineName: {
    ...typography.smallMedium,
    color: colors.muted,
  },
  machineState: {
    ...typography.small,
    color: colors.dim,
  },
  skeletonBody: {
    paddingVertical: 14,
    paddingHorizontal: spacing.x16,
    gap: spacing.x12,
  },
  skeletonHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x12,
  },
  noMatches: {
    ...typography.small,
    color: colors.dim,
    paddingHorizontal: spacing.x16,
    paddingVertical: spacing.x8,
  },
});

import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useConnection } from '../../app/hooks';
import type { Callout } from '../../core/callouts.ts';
import type { EnvironmentRecord } from '../../core/environments.ts';
import type { UsageMeter } from '../../core/usage.ts';
import { fontFamilies, rd } from '../../ui';
import { machineIcon } from '../spaces/model';
import { CalloutsSection } from './CalloutsSection';
import { MachineIcon } from './MachineIcon';
import {
  buildEnvironmentSpaces,
  buildMachineUsage,
  countAgents,
  machineSummary,
} from './model';
import { SpacesSection } from './SpacesSection';
import { UsageSection } from './UsageSection';

const EMPTY_CALLOUTS: Callout[] = [];

export interface MachineBlockProps {
  machine: EnvironmentRecord;
  first: boolean;
  last: boolean;
  meters: UsageMeter[];
  callouts: Callout[] | null;
  now: number;
  onOpenAgent: (environment: string, address: string) => void;
  onOpenCallout: (machineId: string, callout: Callout) => void;
}

export function MachineBlock({
  machine,
  first,
  last,
  meters,
  callouts,
  now,
  onOpenAgent,
  onOpenCallout,
}: MachineBlockProps) {
  const snapshot = useConnection(machine.id);
  const status = snapshot?.status ?? 'offline';
  const online = status === 'online';
  const state = snapshot?.state ?? null;
  const name = snapshot?.environment?.name || machine.name || machine.id;
  const platform = snapshot?.environment?.platform ?? snapshot?.state?.environment?.platform ?? null;
  const icon = machineIcon(platform);

  const calloutList = callouts ?? EMPTY_CALLOUTS;
  const spaces = useMemo(
    () => buildEnvironmentSpaces(state, calloutList),
    [state, calloutList],
  );
  const agents = useMemo(() => countAgents(spaces), [spaces]);
  const usage = useMemo(
    () => buildMachineUsage(meters, machine.id, now),
    [meters, machine.id, now],
  );

  return (
    <View>
      <View style={[styles.machineHeader, { marginTop: first ? 10 : 18 }]}>
        <MachineIcon kind={icon} />
        <Text style={styles.machineName}>{name}</Text>
        {online ? <View style={styles.onlineDot} /> : null}
      </View>
      <Text style={styles.machineMeta}>{machineSummary(online, spaces.length, agents)}</Text>
      <View style={[styles.card, last ? styles.lastCard : null]}>
        {usage ? <UsageSection usage={usage} divider={false} /> : null}
        <SpacesSection
          machineId={machine.id}
          spaces={spaces}
          online={online}
          agents={agents}
          divider={usage !== null}
          onOpenAgent={onOpenAgent}
        />
        {callouts ? (
          <CalloutsSection
            machineId={machine.id}
            callouts={callouts}
            divider
            onOpenCallout={onOpenCallout}
          />
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  machineHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    marginHorizontal: 16,
  },
  machineName: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 22,
    lineHeight: 28,
    letterSpacing: -0.22,
    color: rd.text,
    flexShrink: 1,
  },
  onlineDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: rd.running,
    flexShrink: 0,
  },
  machineMeta: {
    marginTop: 4,
    marginBottom: 12,
    marginHorizontal: 16,
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    lineHeight: 17,
    color: rd.faint,
  },
  card: {
    marginHorizontal: 12,
    borderRadius: 14,
    backgroundColor: rd.card,
    overflow: 'hidden',
  },
  lastCard: {
    marginBottom: 18,
  },
});

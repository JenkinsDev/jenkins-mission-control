import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  useCallouts,
  useCore,
  useEnvironments,
  useUsage,
} from '../../app/hooks';
import { useNav } from '../../app/routes';
import { useShell } from '../../app/shell';
import type { Callout } from '../../core/callouts.ts';
import { fontFamilies } from '../../ui/theme';
import { rd } from '../../ui/tokens';
import { CalloutSheet } from '../callouts';
import { useNow } from '../usage/useNow';
import { MachineBlock } from './MachineBlock';

interface SelectedCallout {
  machineId: string;
  callout: Callout;
}

export function EnvironmentsScreen() {
  const insets = useSafeAreaInsets();
  const environments = useEnvironments();
  const core = useCore();
  const { meters } = useUsage();
  const calloutsSnapshot = useCallouts();
  const nav = useNav();
  const shell = useShell();
  const now = useNow(30_000);
  const [selected, setSelected] = useState<SelectedCallout | null>(null);

  useEffect(() => {
    void core.usage.refresh();
  }, [core]);

  const openAgent = useCallback(
    (environment: string, address: string) => {
      nav.agent({ environment, terminal: address });
    },
    [nav],
  );

  const openCallout = useCallback((machineId: string, callout: Callout) => {
    setSelected({ machineId, callout });
  }, []);

  const selectedCallout = useMemo<SelectedCallout | null>(() => {
    if (!selected) return null;
    const machine = calloutsSnapshot.machines.find(
      (entry: { machineId: string; callouts: Callout[] }) =>
        entry.machineId === selected.machineId,
    );
    const fresh = machine?.callouts.find(
      (callout: Callout) => callout.id === selected.callout.id,
    );
    return { machineId: selected.machineId, callout: fresh ?? selected.callout };
  }, [selected, calloutsSnapshot]);

  return (
    <View style={styles.root}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.content, { paddingTop: insets.top }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.topSpacer} />
        {environments.map((machine, index) => {
          const callouts =
            calloutsSnapshot.machines.find(
              (entry: { machineId: string; callouts: Callout[] }) =>
                entry.machineId === machine.id,
            )?.callouts ?? null;
          return (
            <MachineBlock
              key={machine.id}
              machine={machine}
              first={index === 0}
              last={index === environments.length - 1}
              meters={meters}
              callouts={callouts}
              now={now}
              onOpenAgent={openAgent}
              onOpenCallout={openCallout}
            />
          );
        })}
        <Pressable
          style={styles.addMachine}
          onPress={() => shell.openPlus('machine')}
          accessibilityRole="button"
          accessibilityLabel="Add a machine"
        >
          <Text style={styles.addMachineText}>Add a machine</Text>
        </Pressable>
        <Pressable
          style={styles.manage}
          onPress={() => nav.machines()}
          accessibilityRole="button"
          accessibilityLabel="Manage machines"
        >
          <Text style={styles.manageText}>Manage machines</Text>
        </Pressable>
      </ScrollView>
      {selectedCallout ? (
        <CalloutSheet
          machineId={selectedCallout.machineId}
          callout={selectedCallout.callout}
          onClose={() => setSelected(null)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  scroll: {
    flex: 1,
  },
  content: {
    paddingBottom: 110,
  },
  topSpacer: {
    height: 4,
  },
  // The + sheet's go button (formParts.tsx) in its secondary fill, lined up with the cards.
  addMachine: {
    height: 50,
    marginHorizontal: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  addMachineText: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 15.5,
    lineHeight: 21,
    color: rd.text,
  },
  manage: {
    alignSelf: 'center',
    marginTop: 6,
    paddingVertical: 12,
    paddingHorizontal: 16,
  },
  manageText: {
    fontFamily: fontFamilies.medium,
    fontSize: 13.5,
    lineHeight: 18,
    color: rd.dim,
  },
});

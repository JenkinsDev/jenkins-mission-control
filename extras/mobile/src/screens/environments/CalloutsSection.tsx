import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { CalloutRow } from '../callouts';
import type { Callout } from '../../core/callouts.ts';
import { calloutsSummary, orderedCallouts } from './model';
import { UWrap } from './UWrap';

export interface CalloutsSectionProps {
  machineId: string;
  callouts: Callout[];
  divider: boolean;
  onOpenCallout: (machineId: string, callout: Callout) => void;
}

export function CalloutsSection({
  machineId,
  callouts,
  divider,
  onOpenCallout,
}: CalloutsSectionProps) {
  const [open, setOpen] = useState(false);
  const ordered = useMemo(() => orderedCallouts(callouts), [callouts]);
  const summary = useMemo(() => calloutsSummary(callouts), [callouts]);

  return (
    <UWrap
      label="Callouts"
      meta={summary}
      open={open}
      onToggle={() => setOpen((value) => !value)}
      divider={divider}
      collapsedHeight={10}
    >
      <View style={styles.clist}>
        {ordered.map((callout) => (
          <CalloutRow
            key={callout.id}
            machineId={machineId}
            callout={callout}
            onPress={() => onOpenCallout(machineId, callout)}
          />
        ))}
      </View>
    </UWrap>
  );
}

const styles = StyleSheet.create({
  clist: {
    paddingTop: 2,
    paddingRight: 12,
    paddingBottom: 8,
    paddingLeft: 12,
  },
});

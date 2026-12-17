import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Panel, ProgramIcon, colors, spacing, typography } from '../../ui';
import { MeterBar } from './MeterBar';
import { sameMeterView, type MeterView } from './format';

export interface MeterCardProps {
  view: MeterView;
  showMachine: boolean;
  shared?: string;
}

function MeterCardImpl({ view, showMachine, shared }: MeterCardProps) {
  const meta = [view.account, view.age].filter(Boolean).join(' · ');
  return (
    <Panel>
      <View style={styles.body}>
        <View style={styles.header}>
          <ProgramIcon program={view.icon} size={20} />
          <Text style={styles.title}>{view.title}</Text>
          {showMachine && view.machines ? (
            <Text style={styles.machines} accessibilityLabel={view.machineNames}>
              {view.machines}
            </Text>
          ) : null}
        </View>
        {meta ? <Text style={styles.meta}>{meta}</Text> : null}
        {view.hasBars ? (
          <View style={view.stale ? styles.stale : undefined}>
            {view.limits.map((limit) => (
              <MeterBar
                key={limit.key}
                label={limit.label}
                percent={limit.percent}
                reset={limit.reset}
              />
            ))}
          </View>
        ) : null}
        {shared ? <Text style={styles.shared}>Same account on {shared}</Text> : null}
        {view.note ? (
          <View style={styles.note}>
            <Text style={styles.noteTitle}>{view.note.title}</Text>
            {view.note.detail ? <Text style={styles.noteDetail}>{view.note.detail}</Text> : null}
          </View>
        ) : null}
      </View>
    </Panel>
  );
}

export const MeterCard = memo(
  MeterCardImpl,
  (previous, next) =>
    previous.showMachine === next.showMachine &&
    previous.shared === next.shared &&
    sameMeterView(previous.view, next.view),
);

const styles = StyleSheet.create({
  body: {
    paddingVertical: 14,
    paddingHorizontal: spacing.x16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x12,
  },
  title: {
    ...typography.label,
    flex: 1,
    minWidth: 0,
    color: colors.text,
  },
  machines: {
    ...typography.small,
    color: colors.dim,
    flexShrink: 1,
    textAlign: 'right',
  },
  meta: {
    ...typography.small,
    color: colors.dim,
    marginTop: spacing.x4,
  },
  shared: {
    ...typography.small,
    color: colors.dim,
    marginTop: spacing.x8,
  },
  stale: {
    opacity: 0.5,
  },
  note: {
    marginTop: spacing.x8,
    gap: 2,
  },
  noteTitle: {
    ...typography.small,
    color: colors.muted,
  },
  noteDetail: {
    ...typography.small,
    color: colors.dim,
  },
});

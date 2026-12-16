import { StyleSheet, Text, View } from 'react-native';

import { colors, radii, spacing, typography } from '../../ui';

export interface MeterBarProps {
  label: string;
  percent: number;
  reset: string | null;
}

// UsageBar always writes "Resets …", so this keeps the mock's reset line optional.
export function MeterBar({ label, percent, reset }: MeterBarProps) {
  const clamped = Math.max(0, Math.min(100, percent));
  const fillColor =
    clamped <= 10 ? colors.blocked : clamped <= 30 ? colors.warning : colors.working;
  return (
    <View style={styles.container}>
      <View style={styles.topLine}>
        <Text style={styles.label}>{label}</Text>
        <Text style={styles.value}>{clamped}% left</Text>
      </View>
      <View style={[styles.track, !reset && styles.trackNoReset]}>
        <View style={[styles.fill, { width: `${clamped}%`, backgroundColor: fillColor }]} />
      </View>
      {reset ? <Text style={styles.reset}>Resets {reset}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginTop: spacing.x12,
  },
  topLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x8,
  },
  label: {
    ...typography.small,
    flex: 1,
    minWidth: 0,
    color: colors.muted,
  },
  value: {
    ...typography.smallMedium,
    fontFamily: typography.label.fontFamily,
    color: colors.text,
  },
  track: {
    height: 7,
    borderRadius: radii.bar,
    backgroundColor: colors.barTrack,
    overflow: 'hidden',
    marginTop: spacing.x8,
    marginBottom: 5,
  },
  trackNoReset: {
    marginBottom: 0,
  },
  fill: {
    height: '100%',
    borderRadius: radii.bar,
  },
  reset: {
    ...typography.small,
    color: colors.dim,
  },
});

import type { StyleProp, ViewStyle } from 'react-native';
import { StyleSheet, Text, View } from 'react-native';

import { colors, radii, spacing, typography } from './theme';

export interface UsageBarProps {
  label: string;
  percent: number;
  reset: string;
  style?: StyleProp<ViewStyle>;
}

export function UsageBar({ label, percent, reset, style }: UsageBarProps) {
  const clamped = Math.max(0, Math.min(100, percent));
  const fillColor =
    percent <= 10 ? colors.blocked : percent <= 30 ? colors.warning : colors.working;
  return (
    <View style={[styles.container, style]}>
      <View style={styles.topLine}>
        <Text style={styles.label}>{label}</Text>
        <Text style={styles.value}>{clamped}% left</Text>
      </View>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${clamped}%`, backgroundColor: fillColor }]} />
      </View>
      <Text style={styles.reset}>Resets {reset}</Text>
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
  fill: {
    height: '100%',
    borderRadius: radii.bar,
  },
  reset: {
    ...typography.small,
    color: colors.dim,
  },
});

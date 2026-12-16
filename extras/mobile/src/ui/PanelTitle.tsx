import type { StyleProp, ViewStyle } from 'react-native';
import { StyleSheet, Text, View } from 'react-native';

import { colors, spacing, typography } from './theme';

export type PanelTitleTone = 'default' | 'blocked' | 'urgent' | 'high';

export interface PanelTitleProps {
  title: string;
  count?: number | string;
  tone?: PanelTitleTone;
  style?: StyleProp<ViewStyle>;
}

const TONE_COLORS: Record<PanelTitleTone, string> = {
  default: colors.muted,
  blocked: colors.blocked,
  urgent: colors.urgent,
  high: colors.high,
};

export function PanelTitle({ title, count, tone = 'default', style }: PanelTitleProps) {
  return (
    <View style={[styles.title, style]}>
      <Text style={[styles.titleText, { color: TONE_COLORS[tone] }]}>{title}</Text>
      {count !== undefined ? <Text style={styles.count}>{count}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  title: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x8,
    paddingTop: 14,
    paddingHorizontal: spacing.panelPadding,
    paddingBottom: 6,
  },
  titleText: {
    ...typography.label,
  },
  count: {
    ...typography.body,
    color: colors.dim,
  },
});

import type { ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import { StyleSheet, Text, View } from 'react-native';

import { IconButton } from './IconButton';
import { colors, minTouch, spacing, typography } from './theme';

export interface TitleBarProps {
  title: string;
  subtitle?: string;
  /** How many lines the title may take. */
  lines?: number;
  /** Shows a back arrow. */
  onBack?: () => void;
  actions?: ReactNode;
  style?: StyleProp<ViewStyle>;
}

/** The one header every page uses. */
export function TitleBar({ title, subtitle, lines = 1, onBack, actions, style }: TitleBarProps) {
  return (
    <View style={[styles.bar, onBack ? styles.withBack : null, style]}>
      {onBack ? <IconButton icon="back" label="Back" onPress={onBack} /> : null}
      <View style={styles.texts}>
        <Text style={styles.title} numberOfLines={lines} accessibilityRole="header">
          {title}
        </Text>
        {subtitle ? (
          <Text style={styles.subtitle} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {actions ? <View style={styles.actions}>{actions}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingTop: spacing.x8,
    paddingLeft: spacing.screenEdge,
    paddingRight: spacing.x4,
    paddingBottom: spacing.x12,
  },
  withBack: {
    paddingLeft: spacing.x4,
  },
  texts: {
    flex: 1,
    minWidth: 0,
    // Centres the first line on the buttons beside it.
    paddingTop: (minTouch - typography.title.lineHeight) / 2,
  },
  title: {
    ...typography.title,
  },
  subtitle: {
    ...typography.small,
    color: colors.dim,
    marginTop: 2,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
});

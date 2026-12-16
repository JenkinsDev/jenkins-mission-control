import type { ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import { StyleSheet, Text, View } from 'react-native';

import { IconButton } from './IconButton';
import { colors, spacing, typography } from './theme';

export interface BackBarProps {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  onMore?: () => void;
  actions?: ReactNode;
  style?: StyleProp<ViewStyle>;
}

export function BackBar({
  title,
  subtitle,
  onBack,
  onMore,
  actions,
  style,
}: BackBarProps) {
  return (
    <View style={[styles.bar, style]}>
      <IconButton icon="back" label="Back" onPress={onBack} />
      <View style={styles.texts}>
        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={styles.subtitle} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {actions !== undefined ? (
        <View style={styles.actions}>{actions}</View>
      ) : (
        <IconButton icon="dots" label="More actions" onPress={onMore} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: spacing.x4,
    paddingLeft: spacing.x4,
    paddingRight: spacing.x4,
    paddingBottom: spacing.x8,
  },
  texts: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    ...typography.label,
    color: colors.text,
  },
  subtitle: {
    ...typography.small,
    color: colors.dim,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
});

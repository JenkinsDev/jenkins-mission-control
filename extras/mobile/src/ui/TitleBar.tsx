import type { ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import { StyleSheet, Text, View } from 'react-native';

import { spacing, typography } from './theme';

export interface TitleBarProps {
  title: string;
  actions?: ReactNode;
  style?: StyleProp<ViewStyle>;
}

export function TitleBar({ title, actions, style }: TitleBarProps) {
  return (
    <View style={[styles.bar, style]}>
      <Text style={styles.title}>{title}</Text>
      {actions ? <View style={styles.actions}>{actions}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: spacing.x12,
    paddingLeft: spacing.screenEdge,
    paddingRight: spacing.x4,
    paddingBottom: spacing.x12,
    minHeight: 68,
  },
  title: {
    ...typography.title,
    flex: 1,
    minWidth: 0,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
});

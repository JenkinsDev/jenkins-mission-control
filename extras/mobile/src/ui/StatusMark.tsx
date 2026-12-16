import type { StyleProp, ViewStyle } from 'react-native';
import { StyleSheet, View } from 'react-native';

import { statusColors } from './theme';

export type Status = 'blocked' | 'working' | 'done' | 'idle';

export interface StatusMarkProps {
  status: Status;
  style?: StyleProp<ViewStyle>;
}

export function StatusMark({ status, style }: StatusMarkProps) {
  return <View style={[styles.base, styles[status], style]} />;
}

const styles = StyleSheet.create({
  base: {
    width: 9,
    height: 9,
    borderRadius: 9,
    flexShrink: 0,
    backgroundColor: 'transparent',
  },
  blocked: {
    backgroundColor: statusColors.blocked,
  },
  done: {
    backgroundColor: statusColors.done,
  },
  working: {
    borderWidth: 2,
    borderColor: statusColors.working,
  },
  idle: {
    borderWidth: 1.5,
    borderColor: statusColors.idle,
  },
});

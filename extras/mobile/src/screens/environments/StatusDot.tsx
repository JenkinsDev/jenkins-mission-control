import type { StyleProp, ViewStyle } from 'react-native';
import { StyleSheet, View } from 'react-native';

import { rd } from '../../ui';
import type { DisplayStatus } from './model';

export interface StatusDotProps {
  status: DisplayStatus;
  style?: StyleProp<ViewStyle>;
}

export function StatusDot({ status, style }: StatusDotProps) {
  return <View style={[styles.base, styles[status], style]} />;
}

const styles = StyleSheet.create({
  base: {
    width: 8,
    height: 8,
    borderRadius: 4,
    flexShrink: 0,
  },
  needs: {
    backgroundColor: rd.needs,
  },
  stalled: {
    backgroundColor: rd.stalled,
  },
  read: {
    backgroundColor: rd.read,
  },
  running: {
    borderWidth: 1.8,
    borderColor: rd.running,
  },
  idle: {
    borderWidth: 1.5,
    borderColor: rd.idle,
    opacity: 0.6,
  },
});

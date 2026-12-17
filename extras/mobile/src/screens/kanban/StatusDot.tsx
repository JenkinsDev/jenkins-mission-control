import type { StyleProp, ViewStyle } from 'react-native';
import { StyleSheet, View } from 'react-native';

import type { Terminal } from '../../core/protocol.ts';
import { rd } from '../../ui/tokens';

export type DotStatus = 'needs' | 'stalled' | 'read' | 'running' | 'idle';

/** Maps a terminal status to the mock's five status colours. */
export function dotStatus(status: Terminal['status'] | undefined): DotStatus {
  if (status === 'blocked') return 'needs';
  if (status === 'error') return 'stalled';
  if (status === 'done') return 'read';
  if (status === 'working') return 'running';
  return 'idle';
}

export interface StatusDotProps {
  status: Terminal['status'] | undefined;
  style?: StyleProp<ViewStyle>;
}

export function StatusDot({ status, style }: StatusDotProps) {
  return <View style={[styles.base, styles[dotStatus(status)], style]} />;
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

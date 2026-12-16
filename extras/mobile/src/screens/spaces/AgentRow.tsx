import { memo } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';

import { StatusMark, colors, spacing, typography } from '../../ui';
import { sameAgent, type AgentRowModel, type AgentStatus } from './model';

const STATUS_LABEL: Record<AgentStatus, string> = {
  blocked: 'needs you',
  working: 'working',
  done: 'done',
  idle: 'idle',
};

export interface AgentRowProps {
  environment: string;
  agent: AgentRowModel;
  disabled: boolean;
  onOpenAgent: (environment: string, address: string) => void;
}

function AgentRowImpl({ environment, agent, disabled, onOpenAgent }: AgentRowProps) {
  return (
    <Pressable
      style={({ pressed }) => [
        styles.row,
        { paddingLeft: 26 + agent.depth * 14 },
        !disabled && pressed ? styles.pressed : null,
      ]}
      onPress={() => onOpenAgent(environment, agent.address)}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={`${agent.name}, ${STATUS_LABEL[agent.status]}`}
      accessibilityState={{ disabled }}
    >
      <StatusMark status={agent.status} style={styles.dot} />
      <Text style={[styles.name, agent.helper ? styles.helperName : null]}>{agent.name}</Text>
    </Pressable>
  );
}

export const AgentRow = memo(
  AgentRowImpl,
  (previous, next) =>
    previous.environment === next.environment &&
    previous.disabled === next.disabled &&
    previous.onOpenAgent === next.onOpenAgent &&
    sameAgent(previous.agent, next.agent),
);

const styles = StyleSheet.create({
  row: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 23,
    paddingRight: spacing.x16,
    paddingVertical: 11,
  },
  dot: {
    marginTop: 6,
  },
  name: {
    ...typography.body,
    flex: 1,
    minWidth: 0,
    color: colors.text,
  },
  helperName: {
    color: colors.muted,
  },
  pressed: {
    opacity: 0.65,
  },
});

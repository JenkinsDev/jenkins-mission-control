import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon, Panel, StatusMark, colors, fontFamilies, spacing, typography } from '../../ui/index';
import type { AgentView } from './agent.ts';
import {
  LINK_KINDS,
  columnOfCard,
  linkTargets,
  priorityLabel,
} from './model';
import type { Board, Card, LinkKind } from './types.ts';

export interface CardMetaProps {
  board: Board;
  card: Card;
  agent: AgentView | null;
  canEdit: boolean;
  onColumn: () => void;
  onPriority: () => void;
  onLink: (way: LinkKind) => void;
  onAgent: () => void;
}

function MetaRow({
  label,
  value,
  first,
  onPress,
  disabled,
}: {
  label: string;
  value: string;
  first: boolean;
  onPress?: () => void;
  disabled?: boolean;
}) {
  const content = (
    <>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.value} numberOfLines={2}>
        {value}
      </Text>
      {onPress ? (
        <Icon name="ch" size={16} color={disabled ? colors.dim : colors.muted} />
      ) : null}
    </>
  );
  if (!onPress) return <View style={styles.row}>{content}</View>;
  return (
    <Pressable
      style={({ pressed }) => [
        styles.row,
        first ? null : styles.rowDivider,
        pressed && !disabled ? styles.pressed : null,
      ]}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={`${label} ${value}`}
      accessibilityState={{ disabled: Boolean(disabled) }}
    >
      {content}
    </Pressable>
  );
}

export function CardMeta({
  board,
  card,
  agent,
  canEdit,
  onColumn,
  onPriority,
  onLink,
  onAgent,
}: CardMetaProps) {
  const column = columnOfCard(board, card.column_id) || 'Unknown column';
  const needs = linkTargets(card, LINK_KINDS[0]).join(', ');
  const neededBy = linkTargets(card, LINK_KINDS[1]).join(', ');
  const together = linkTargets(card, LINK_KINDS[2]).join(', ');
  const agentLive = Boolean(agent?.live);
  return (
    <Panel style={styles.panel}>
      <MetaRow
        label="Column"
        value={column}
        first
        onPress={onColumn}
        disabled={!canEdit}
      />
      <MetaRow
        label="Priority"
        value={priorityLabel(card.priority)}
        first={false}
        onPress={onPriority}
        disabled={!canEdit}
      />
      <MetaRow
        label="Needs"
        value={needs || 'None'}
        first={false}
        onPress={() => onLink(LINK_KINDS[0])}
        disabled={!canEdit}
      />
      <MetaRow
        label="Needed by"
        value={neededBy || 'None'}
        first={false}
        onPress={() => onLink(LINK_KINDS[1])}
        disabled={!canEdit}
      />
      <MetaRow
        label="Goes with"
        value={together || 'None'}
        first={false}
        onPress={() => onLink(LINK_KINDS[2])}
        disabled={!canEdit}
      />
      {agent ? (
        <Pressable
          style={({ pressed }) => [
            styles.row,
            styles.rowDivider,
            pressed && agentLive ? styles.pressed : null,
          ]}
          onPress={onAgent}
          disabled={!agentLive}
          accessibilityRole="button"
          accessibilityLabel={agentLive ? `Open agent ${agent.name}` : 'Agent ended'}
          accessibilityState={{ disabled: !agentLive }}
        >
          <Text style={styles.label}>Agent</Text>
          {agentLive ? (
            <>
              <StatusMark status={agent.status} />
              <Text style={styles.value} numberOfLines={1}>
                {agent.name}
              </Text>
              <Icon name="ch" size={16} color={colors.muted} />
            </>
          ) : (
            <Text style={[styles.value, styles.ended]} numberOfLines={1}>
              agent ended
            </Text>
          )}
        </Pressable>
      ) : null}
    </Panel>
  );
}

const styles = StyleSheet.create({
  panel: {
    marginBottom: spacing.x12,
  },
  row: {
    minHeight: 44,
    paddingHorizontal: spacing.panelPadding,
    paddingVertical: 11,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x8,
  },
  rowDivider: {
    borderTopWidth: 1,
    borderTopColor: colors.divider,
  },
  pressed: {
    backgroundColor: colors.raised,
  },
  label: {
    ...typography.body,
    flex: 1,
    minWidth: 0,
    color: colors.muted,
  },
  value: {
    fontFamily: fontFamilies.regular,
    fontSize: 15,
    lineHeight: 21,
    color: colors.text,
    flexShrink: 1,
    textAlign: 'right',
  },
  ended: {
    color: colors.dim,
  },
});

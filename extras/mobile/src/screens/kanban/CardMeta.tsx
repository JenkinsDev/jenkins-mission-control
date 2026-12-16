import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { StatusMark, Tag, colors, minTouch, spacing, typography } from '../../ui/index';
import type { AgentView } from './agent.ts';
import { LINK_KINDS, linkTargets, priorityLabel, priorityTone } from './model';
import type { Card, LinkKind } from './types.ts';

export interface CardMetaProps {
  card: Card;
  agent: AgentView | null;
  canEdit: boolean;
  onPriority: () => void;
  onLink: (way: LinkKind) => void;
  onNewLink: () => void;
  onAgent: () => void;
}

function Item({
  label,
  disabled,
  onPress,
  children,
}: {
  label: string;
  disabled: boolean;
  onPress: () => void;
  children: ReactNode;
}) {
  return (
    <Pressable
      style={({ pressed }) => [styles.item, pressed ? styles.pressed : null]}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
    >
      {children}
    </Pressable>
  );
}

/** Priority, links and agent on one line of tappable words that wraps when it has to. */
export function CardMeta({
  card,
  agent,
  canEdit,
  onPriority,
  onLink,
  onNewLink,
  onAgent,
}: CardMetaProps) {
  const priority = priorityLabel(card.priority);
  return (
    <View style={styles.line}>
      <Item label={`Priority: ${priority}`} disabled={!canEdit} onPress={onPriority}>
        {card.priority ? (
          <Tag label={priority} tone={priorityTone(card.priority)} style={styles.word} />
        ) : (
          <Text style={styles.quiet}>{priority}</Text>
        )}
      </Item>
      {LINK_KINDS.map((way) => {
        const names = linkTargets(card, way).join(', ');
        if (!names) return null;
        const label = `${way.label} ${names}`;
        return (
          <Item key={way.key} label={label} disabled={!canEdit} onPress={() => onLink(way)}>
            <Tag label={label} style={styles.word} />
          </Item>
        );
      })}
      {canEdit ? (
        <Item label="Link a card" disabled={false} onPress={onNewLink}>
          <Text style={styles.quiet}>Link a card</Text>
        </Item>
      ) : null}
      {agent ? (
        <Item
          label={agent.live ? `Open agent ${agent.name}` : 'Agent ended'}
          disabled={!agent.live}
          onPress={onAgent}
        >
          {agent.live ? (
            <>
              <StatusMark status={agent.status} />
              <Text style={styles.agent} numberOfLines={1}>
                {agent.name}
              </Text>
            </>
          ) : (
            <Text style={styles.quiet}>Agent ended</Text>
          )}
        </Item>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  line: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: 18,
    paddingHorizontal: spacing.screenEdge,
  },
  item: {
    minHeight: minTouch,
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x8,
  },
  // Tag sits at the top of its row unless told otherwise.
  word: {
    alignSelf: 'center',
  },
  pressed: {
    opacity: 0.6,
  },
  quiet: {
    ...typography.small,
    color: colors.dim,
  },
  agent: {
    ...typography.smallMedium,
    flexShrink: 1,
  },
});

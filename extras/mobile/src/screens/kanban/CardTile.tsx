import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon, StatusMark, Tag, colors, radii, spacing, typography } from '../../ui/index';
import type { Status } from '../../ui/index';
import { priorityLabel, priorityTone } from './model.ts';
import type { CardSummary } from './types.ts';

interface CardTileProps {
  card: CardSummary;
  /** Shown in place of the priority, where the cards are already grouped by it. */
  column?: string;
  waiting: string | null;
  agentName: string | null;
  agentStatus: Status | null;
  agentLive: boolean;
  agentEnded: boolean;
  disabled: boolean;
  onPress: (card: CardSummary) => void;
  onLongPress: (card: CardSummary) => void;
}

export const CardTile = memo(function CardTile({
  card,
  column,
  waiting,
  agentName,
  agentStatus,
  agentLive,
  agentEnded,
  disabled,
  onPress,
  onLongPress,
}: CardTileProps) {
  return (
    <Pressable
      style={({ pressed }) => [styles.card, pressed && !disabled ? styles.cardPressed : null]}
      onPress={() => onPress(card)}
      onLongPress={() => onLongPress(card)}
      delayLongPress={350}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={`${card.id} ${card.title}`}
      accessibilityState={{ disabled }}
    >
      <View style={styles.cardMeta}>
        <Text style={styles.cardId}>{card.id}</Text>
        {column ? (
          <Text style={styles.cardId} numberOfLines={1}>
            {column}
          </Text>
        ) : card.priority ? (
          <Tag label={priorityLabel(card.priority)} tone={priorityTone(card.priority)} />
        ) : null}
      </View>
      <Text style={styles.cardTitle} numberOfLines={3}>
        {card.title}
      </Text>
      {waiting || agentLive || agentEnded ? (
        <View style={styles.cardFoot}>
          {waiting ? (
            <View style={styles.footItem}>
              <Icon name="clock" size={16} color={colors.dim} />
              <Text style={styles.footText} numberOfLines={1}>
                {waiting}
              </Text>
            </View>
          ) : null}
          {agentLive && agentStatus && agentName ? (
            <View style={styles.footItem}>
              <StatusMark status={agentStatus} />
              <Text style={styles.footText} numberOfLines={1}>
                {agentName}
              </Text>
            </View>
          ) : agentEnded ? (
            <Text style={[styles.footText, styles.footEnded]}>agent ended</Text>
          ) : null}
        </View>
      ) : null}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  card: {
    marginBottom: 10,
    padding: 14,
    borderRadius: radii.card,
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.panelBorder,
  },
  cardPressed: {
    opacity: 0.75,
  },
  cardMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x8,
    marginBottom: 5,
  },
  cardId: {
    ...typography.small,
    color: colors.dim,
  },
  cardTitle: {
    fontFamily: typography.medium.fontFamily,
    fontSize: 16,
    lineHeight: 22,
    color: colors.text,
  },
  cardFoot: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.x8,
    marginTop: 10,
  },
  footItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x4,
    flexShrink: 1,
    maxWidth: '100%',
  },
  footText: {
    ...typography.small,
    color: colors.muted,
    flexShrink: 1,
  },
  footEnded: {
    color: colors.dim,
  },
});

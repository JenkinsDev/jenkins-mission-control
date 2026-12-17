import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { fontFamilies, rd } from '../../ui/index';
import type { CardAgent } from './agent.ts';
import { priorityLabel } from './model.ts';
import { StatusDot } from './StatusDot';
import type { CardSummary } from './types.ts';

export interface CardTileProps {
  card: CardSummary;
  /** The column colour for the dot before the card number. */
  color: string;
  agent: CardAgent | null;
  waiting: string[];
  /** False in a Done column, where the mock leaves the agent off. */
  showAgent?: boolean;
  onPress: (card: CardSummary) => void;
}

export const CardTile = memo(function CardTile({
  card,
  color,
  agent,
  waiting,
  showAgent = true,
  onPress,
}: CardTileProps) {
  const priority = card.priority ? priorityLabel(card.priority) : null;
  return (
    <Pressable
      style={styles.card}
      onPress={() => onPress(card)}
      accessibilityRole="button"
      accessibilityLabel={`${card.id} ${card.title}`}
    >
      <Text style={styles.title}>{card.title}</Text>
      <View style={styles.metaRow}>
        <View style={[styles.metaDot, { backgroundColor: color }]} />
        <Text style={styles.meta} numberOfLines={1}>
          {card.id}
          {priority ? (
            <Text>
              {' · '}
              <Text style={card.priority === 'urgent' ? styles.urgent : null}>{priority}</Text>
            </Text>
          ) : null}
        </Text>
      </View>
      {showAgent && agent ? (
        <View style={styles.agentRow}>
          <StatusDot status={agent.status} />
          <Text style={styles.agentText} numberOfLines={1}>
            {agent.title}
          </Text>
        </View>
      ) : null}
      {waiting.length ? (
        <View style={styles.waitRow}>
          <Svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke={rd.dim} strokeWidth={2}>
            <Circle cx={12} cy={12} r={8} />
            <Path d="M12 8v4l3 2" />
          </Svg>
          <Text style={styles.waitText}>{`Waiting on ${waiting.join(', ')}`}</Text>
        </View>
      ) : null}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  card: {
    paddingVertical: 13,
    paddingHorizontal: 15,
    borderRadius: 12,
    backgroundColor: rd.card,
  },
  title: {
    fontFamily: fontFamilies.medium,
    fontSize: 15,
    lineHeight: 20,
    color: rd.text,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
  },
  metaDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    marginRight: 7,
  },
  meta: {
    flexShrink: 1,
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    lineHeight: 17,
    color: rd.faint,
  },
  urgent: {
    fontFamily: fontFamilies.semiBold,
    color: rd.text,
  },
  agentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginTop: 6,
  },
  agentText: {
    flexShrink: 1,
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    lineHeight: 17,
    color: rd.muted,
  },
  waitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 5,
  },
  waitText: {
    flexShrink: 1,
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    lineHeight: 17,
    color: rd.dim,
  },
});

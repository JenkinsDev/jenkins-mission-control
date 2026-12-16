import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { colors, fontFamilies, minTouch, spacing } from '../../ui/index';
import type { Column } from './types.ts';

export interface StageTrackProps {
  columns: readonly Column[];
  columnId: number;
  disabled: boolean;
  /** Moves the card. Resolves false when the move failed. */
  onMove: (columnId: number) => Promise<boolean>;
}

const FILL = { duration: 260, easing: Easing.out(Easing.cubic) };
// With more columns than this, only the card's own column has room for its name.
const NAMED = 4;

function Stage({
  name,
  filled,
  current,
  named,
  disabled,
  onPress,
}: {
  name: string;
  filled: boolean;
  current: boolean;
  named: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  const fill = useSharedValue(filled ? 1 : 0);
  useEffect(() => {
    fill.value = withTiming(filled ? 1 : 0, FILL);
  }, [fill, filled]);
  const fillStyle = useAnimatedStyle(() => ({ width: `${fill.value * 100}%` }));
  return (
    <Pressable
      style={[styles.stage, current && !named ? styles.wide : null]}
      onPress={onPress}
      disabled={disabled || current}
      accessibilityRole="button"
      accessibilityLabel={current ? `In ${name}` : `Move to ${name}`}
      accessibilityState={{ selected: current, disabled }}
    >
      <View style={styles.bar}>
        <Animated.View style={[styles.fill, fillStyle]} />
      </View>
      {named || current ? (
        <Text style={[styles.name, current ? styles.currentName : null]} numberOfLines={1}>
          {name}
        </Text>
      ) : null}
    </Pressable>
  );
}

/** The board's columns as a track, filled up to the card's own. Tap one to move the card. */
export function StageTrack({ columns, columnId, disabled, onMove }: StageTrackProps) {
  const [going, setGoing] = useState<number | null>(null);
  const shown = going ?? columnId;
  const at = columns.findIndex((column) => column.id === shown);
  return (
    <View style={styles.track}>
      {columns.map((column, index) => (
        <Stage
          key={column.id}
          name={column.name}
          filled={index <= at}
          current={index === at}
          named={columns.length <= NAMED}
          disabled={disabled || going !== null}
          onPress={() => {
            setGoing(column.id);
            void onMove(column.id).finally(() => setGoing(null));
          }}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    gap: spacing.x4,
    paddingHorizontal: spacing.screenEdge,
  },
  stage: {
    flex: 1,
    minWidth: 0,
    minHeight: minTouch,
    paddingTop: spacing.x8,
    gap: spacing.x8,
  },
  wide: {
    flex: 3,
  },
  bar: {
    height: 3,
    backgroundColor: colors.barTrack,
  },
  fill: {
    height: 3,
    backgroundColor: colors.accentLine,
  },
  name: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    lineHeight: 18,
    color: colors.dim,
  },
  currentName: {
    fontFamily: fontFamilies.medium,
    color: colors.text,
  },
});

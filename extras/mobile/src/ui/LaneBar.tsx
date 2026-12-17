import { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { fontFamilies } from './theme';
import { rd } from './tokens';

// CSS `transition: opacity .3s` uses the default `ease` curve.
const CSS_EASE = Easing.bezier(0.25, 0.1, 0.25, 1);
const DIM = 0.45;

/**
 * A lane's share of the colour bar. The square root keeps a busy lane from
 * squeezing the others, and an empty lane keeps half a share so it can still be tapped.
 * Counts 1, 0, 4 and 1 give the mock's 1, 0.5, 2 and 1.
 */
export function laneFlex(count: number): number {
  return Math.max(0.5, Math.sqrt(Math.max(0, count)));
}

function Segment({
  color,
  flex,
  active,
  label,
  onPress,
}: {
  color: string;
  flex: number;
  active: boolean;
  label: string;
  onPress: () => void;
}) {
  const opacity = useSharedValue(active ? 1 : DIM);
  useEffect(() => {
    opacity.value = withTiming(active ? 1 : DIM, { duration: 300, easing: CSS_EASE });
  }, [active, opacity]);
  const style = useAnimatedStyle(() => ({ opacity: opacity.value }));

  return (
    <Pressable
      style={{ flex }}
      onPress={onPress}
      hitSlop={{ top: 8, bottom: 8 }}
      accessibilityRole="tab"
      accessibilityLabel={label}
      accessibilityState={{ selected: active }}
    >
      <Animated.View style={[styles.segment, { backgroundColor: color }, style]} />
    </Pressable>
  );
}

export interface LaneBarLane {
  key: string;
  title: string;
  color: string;
  count: number;
}

export interface LaneBarLabel {
  key: string;
  count: number;
  /** The words after the count, such as "to read". */
  text: string;
}

export interface LaneBarProps {
  lanes: readonly LaneBarLane[];
  labels: readonly LaneBarLabel[];
  activeIndex: number;
  onSelect: (index: number) => void;
}

/** The colour bar that works as the lane tabs, and the count line under it. */
export function LaneBar({ lanes, labels, activeIndex, onSelect }: LaneBarProps) {
  return (
    <View>
      <View style={styles.bar}>
        {lanes.map((lane, index) => (
          <Segment
            key={lane.key}
            color={lane.color}
            flex={laneFlex(lane.count)}
            active={index === activeIndex}
            label={`${lane.title}: ${lane.count}`}
            onPress={() => onSelect(index)}
          />
        ))}
      </View>
      <View style={styles.barl}>
        {labels.map((entry) => (
          <Text key={entry.key} style={styles.barlText}>
            <Text style={styles.barlCount}>{entry.count}</Text> {entry.text}
          </Text>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    gap: 4,
    height: 10,
    marginTop: 6,
    marginBottom: 4,
    marginHorizontal: 16,
  },
  segment: {
    flex: 1,
    borderRadius: 5,
  },
  // Round 32 sets the counts 14 apart from the left, where round 31 spread them out.
  barl: {
    flexDirection: 'row',
    gap: 14,
    marginHorizontal: 16,
    height: 16,
  },
  barlText: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    lineHeight: 16,
    color: rd.faint,
  },
  barlCount: {
    fontFamily: fontFamilies.semiBold,
    color: rd.text,
  },
});

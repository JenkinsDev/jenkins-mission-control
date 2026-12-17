import { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { fontFamilies, rd } from '../../ui';
import { HOME_SECTIONS, laneFlex } from './model.ts';

// CSS `transition: opacity .3s` uses the default `ease` curve.
const CSS_EASE = Easing.bezier(0.25, 0.1, 0.25, 1);
const DIM = 0.45;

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

export interface LaneBarProps {
  counts: readonly number[];
  activeIndex: number;
  onSelect: (index: number) => void;
}

/** The colour bar that works as the lane tabs, and the count line under it. */
export function LaneBar({ counts, activeIndex, onSelect }: LaneBarProps) {
  const labelled = HOME_SECTIONS.map((section, index) => ({
    key: section.key,
    text: section.title.toLowerCase(),
    count: counts[index] ?? 0,
  })).filter((entry) => entry.count > 0);

  return (
    <View>
      <View style={styles.bar}>
        {HOME_SECTIONS.map((section, index) => (
          <Segment
            key={section.key}
            color={section.color}
            flex={laneFlex(counts[index] ?? 0)}
            active={index === activeIndex}
            label={`${section.title}: ${counts[index] ?? 0}`}
            onPress={() => onSelect(index)}
          />
        ))}
      </View>
      <View style={styles.barl}>
        {labelled.map((entry) => (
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
  barl: {
    flexDirection: 'row',
    justifyContent: 'space-between',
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

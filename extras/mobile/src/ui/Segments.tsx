import { useEffect } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { colors, fontFamilies, minTouch } from './theme';

export interface SegmentOption {
  value: string;
  label: string;
}

/** Where the highlight's two edges are, counted in options. */
interface SegmentMotion {
  left: SharedValue<number>;
  right: SharedValue<number>;
}

export interface SegmentsProps {
  options: readonly SegmentOption[];
  value: string;
  onChange: (value: string) => void;
  style?: StyleProp<ViewStyle>;
}

const LEAD = { duration: 210, easing: Easing.out(Easing.cubic) };
const TRAIL = { duration: 380, easing: Easing.out(Easing.cubic) };

/** Moves the highlight to `index`. The front edge goes first, so it stretches on the way. */
function useSegmentMotion(index: number): SegmentMotion {
  const left = useSharedValue(index);
  const right = useSharedValue(index + 1);
  useEffect(() => {
    const forward = index > left.value;
    left.value = withTiming(index, forward ? TRAIL : LEAD);
    right.value = withTiming(index + 1, forward ? LEAD : TRAIL);
  }, [index, left, right]);
  return { left, right };
}

function Label({ text, index, motion }: { text: string; index: number; motion: SegmentMotion }) {
  const color = useAnimatedStyle(() => {
    const middle = (motion.left.value + motion.right.value) / 2 - 0.5;
    const on = Math.max(0, 1 - Math.abs(middle - index));
    return { color: interpolateColor(on, [0, 1], [colors.dim, colors.text]) };
  });
  return (
    <Animated.Text style={[styles.label, color]} numberOfLines={1}>
      {text}
    </Animated.Text>
  );
}

export function Segments({ options, value, onChange, style }: SegmentsProps) {
  const moving = useSegmentMotion(Math.max(0, options.findIndex((option) => option.value === value)));
  const count = options.length;
  const highlight = useAnimatedStyle(() => ({
    left: `${(moving.left.value / count) * 100}%`,
    right: `${(1 - moving.right.value / count) * 100}%`,
  }));
  return (
    <View style={[styles.container, style]}>
      <View style={styles.track} pointerEvents="none">
        <Animated.View style={[styles.highlight, highlight]} />
      </View>
      {options.map((option, index) => (
        <Pressable
          key={option.value}
          style={styles.option}
          onPress={() => onChange(option.value)}
          accessibilityRole="button"
          accessibilityLabel={option.label}
          accessibilityState={{ selected: option.value === value }}
        >
          <Label text={option.label} index={index} motion={moving} />
        </Pressable>
      ))}
    </View>
  );
}

const PADDING = 4;

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    backgroundColor: 'rgba(10,12,26,0.8)',
    borderRadius: minTouch / 2 + PADDING,
    padding: PADDING,
    alignSelf: 'stretch',
  },
  track: {
    position: 'absolute',
    top: PADDING,
    right: PADDING,
    bottom: PADDING,
    left: PADDING,
  },
  highlight: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    borderRadius: minTouch / 2,
    backgroundColor: colors.raised,
  },
  option: {
    flex: 1,
    minHeight: minTouch,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontFamily: fontFamilies.medium,
    fontSize: 14,
    lineHeight: 20,
  },
});

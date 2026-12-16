import { useEffect, useRef, type ComponentRef } from 'react';
import type { LayoutChangeEvent, StyleProp, ViewStyle } from 'react-native';
import { Pressable, ScrollView, StyleSheet } from 'react-native';
import Animated, {
  interpolateColor,
  useAnimatedStyle,
  useDerivedValue,
  withTiming,
} from 'react-native-reanimated';

import { colors, fontFamilies, minTouch, radii, spacing } from './theme';

export interface ChipItem {
  value: string;
  label: string;
  count?: number;
}

export interface ChipsProps {
  items: readonly ChipItem[];
  value: string;
  onChange: (value: string) => void;
  onLongPress?: (value: string) => void;
  style?: StyleProp<ViewStyle>;
}

interface ChipProps {
  item: ChipItem;
  selected: boolean;
  onPress: () => void;
  onLongPress?: () => void;
  onLayout: (event: LayoutChangeEvent) => void;
}

function Chip({ item, selected, onPress, onLongPress, onLayout }: ChipProps) {
  const on = useDerivedValue(() => withTiming(selected ? 1 : 0, { duration: 180 }), [selected]);
  const chip = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(on.value, [0, 1], ['rgba(38,38,64,0)', colors.raised]),
  }));
  const label = useAnimatedStyle(() => ({
    color: interpolateColor(on.value, [0, 1], [colors.muted, colors.text]),
  }));
  return (
    <Pressable
      style={styles.press}
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={350}
      onLayout={onLayout}
      accessibilityRole="button"
      accessibilityLabel={item.label}
      accessibilityState={{ selected }}
    >
      <Animated.View style={[styles.chip, chip]}>
        <Animated.Text style={[styles.label, label]}>{item.label}</Animated.Text>
        {item.count !== undefined ? (
          <Animated.Text style={[styles.label, styles.count, label]}>{item.count}</Animated.Text>
        ) : null}
      </Animated.View>
    </Pressable>
  );
}

export function Chips({ items, value, onChange, onLongPress, style }: ChipsProps) {
  const list = useRef<ComponentRef<typeof ScrollView>>(null);
  const starts = useRef(new Map<string, number>());
  // Keeps the chosen chip in view when something else chooses it.
  useEffect(() => {
    const start = starts.current.get(value);
    if (start !== undefined) list.current?.scrollTo({ x: Math.max(0, start - 64), animated: true });
  }, [value]);
  return (
    <ScrollView
      ref={list}
      horizontal
      showsHorizontalScrollIndicator={false}
      style={style}
      contentContainerStyle={styles.content}
    >
      {items.map((item) => (
        <Chip
          key={item.value}
          item={item}
          selected={item.value === value}
          onPress={() => onChange(item.value)}
          onLongPress={onLongPress ? () => onLongPress(item.value) : undefined}
          onLayout={(event) => starts.current.set(item.value, event.nativeEvent.layout.x)}
        />
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: spacing.x4,
    paddingHorizontal: spacing.screenEdge - spacing.x4,
    paddingBottom: spacing.x12,
  },
  press: {
    minHeight: minTouch,
    justifyContent: 'center',
  },
  chip: {
    minHeight: 38,
    paddingHorizontal: 12,
    borderRadius: radii.pill,
    flexDirection: 'row',
    alignItems: 'center',
  },
  label: {
    fontFamily: fontFamilies.medium,
    fontSize: 14,
    lineHeight: 19,
  },
  count: {
    marginLeft: 5,
    opacity: 0.6,
  },
});

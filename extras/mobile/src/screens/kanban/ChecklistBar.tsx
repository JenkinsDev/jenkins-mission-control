import { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Path, Rect } from 'react-native-svg';

import { Icon, curves, fontFamilies, rd } from '../../ui/index';
import { CHECKLIST_TITLE, checklistCount, itemCount } from './items.ts';
import type { Item } from './types.ts';

// The checklist progress bar under a card's title. With no items yet it is a plain
// Checklist row that opens the sheet so the first item can be added.

const FILL = { duration: 220, easing: Easing.bezier(...curves.ease) };

/** The list icon the checklist count and progress bar use. */
export function ChecklistGlyph({ size = 16, color = rd.dim }: { size?: number; color?: string }) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <Rect x={4} y={4} width={16} height={16} rx={3} />
      <Path d="m8.5 12 2.4 2.4 4.6-5" />
    </Svg>
  );
}

export interface ChecklistBarProps {
  items: readonly Item[];
  onPress: () => void;
}

export function ChecklistBar({ items, onPress }: ChecklistBarProps) {
  const count = itemCount(items);
  const countText = checklistCount(count);
  const percentage = count.total ? (count.done / count.total) * 100 : 0;
  const width = useSharedValue(percentage);
  useEffect(() => {
    width.value = withTiming(percentage, FILL);
  }, [percentage, width]);
  const fillStyle = useAnimatedStyle(() => ({ width: `${width.value}%` }));

  if (!countText) {
    return (
      <Pressable
        style={({ pressed }) => [styles.plain, pressed ? styles.pressed : null]}
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={CHECKLIST_TITLE}
      >
        <Text style={styles.plainLabel}>{CHECKLIST_TITLE}</Text>
        <Icon name="ch" size={16} color={rd.dim} />
      </Pressable>
    );
  }

  return (
    <Pressable
      style={({ pressed }) => [styles.bar, pressed ? styles.pressed : null]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Open checklist, ${countText}`}
    >
      <ChecklistGlyph size={16} color={rd.dim} />
      <View style={styles.track}>
        <Animated.View style={[styles.fill, fillStyle]} />
      </View>
      <Text style={styles.count}>{countText}</Text>
      <Icon name="ch" size={16} color={rd.dim} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    width: '100%',
    minHeight: 48,
    paddingHorizontal: 12,
    marginBottom: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
    backgroundColor: 'rgba(255,255,255,0.045)',
  },
  track: {
    flex: 1,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.09)',
    overflow: 'hidden',
  },
  fill: {
    height: 4,
    borderRadius: 2,
    backgroundColor: rd.done,
  },
  count: {
    fontFamily: fontFamilies.medium,
    fontSize: 12.5,
    lineHeight: 17,
    color: rd.faint,
  },
  plain: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    width: '100%',
    minHeight: 48,
    marginBottom: 4,
  },
  plainLabel: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 12.5,
    lineHeight: 17,
    color: rd.muted,
  },
  pressed: {
    opacity: 0.7,
  },
});

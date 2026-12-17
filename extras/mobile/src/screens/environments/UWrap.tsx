import { useEffect, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { fontFamilies, rd } from '../../ui';
import { Collapsible } from './Collapsible';

const CHEVRON_MS = 300;
// `.uchev { transition: transform .3s; }` uses the browser's default ease.
const CHEVRON_EASE = Easing.bezier(0.25, 0.1, 0.25, 1);

function Chevron() {
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={rd.dim} strokeWidth={2}>
      <Path d="M6 9l6 6 6-6" />
    </Svg>
  );
}

export interface UWrapProps {
  label: string;
  meta: string;
  open: boolean;
  onToggle: () => void;
  divider: boolean;
  collapsedHeight?: number;
  children: ReactNode;
}

export function UWrap({
  label,
  meta,
  open,
  onToggle,
  divider,
  collapsedHeight = 0,
  children,
}: UWrapProps) {
  const rotation = useSharedValue(open ? 1 : 0);

  useEffect(() => {
    rotation.value = withTiming(open ? 1 : 0, {
      duration: CHEVRON_MS,
      easing: CHEVRON_EASE,
    });
  }, [open, rotation]);

  const chevronStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${rotation.value * 180}deg` }],
  }));

  return (
    <View style={divider ? styles.divider : undefined}>
      <Pressable
        style={styles.row}
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${label}, ${meta}`}
      >
        <View style={styles.tx}>
          <Text style={styles.nm}>{label}</Text>
          <Text style={styles.meta}>{meta}</Text>
        </View>
        <Animated.View style={chevronStyle}>
          <Chevron />
        </Animated.View>
      </Pressable>
      <Collapsible open={open} collapsedHeight={collapsedHeight}>
        {children}
      </Collapsible>
    </View>
  );
}

const styles = StyleSheet.create({
  divider: {
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.06)',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 13,
    paddingHorizontal: 16,
  },
  tx: {
    flex: 1,
    minWidth: 0,
  },
  nm: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 15,
    lineHeight: 20,
    color: rd.text,
  },
  meta: {
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    lineHeight: 17,
    color: rd.faint,
    marginTop: 2,
  },
});

import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useState } from 'react';
import type { LayoutChangeEvent } from 'react-native';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { useShell, type PageIndex } from '../app/shell';
import { fontFamilies } from './theme';
import { curves, rd } from './tokens';
import { useOverlayOpen } from './page';

const PAGES = ['Agents', 'Environments', 'Kanban'] as const;

// CSS `ease`, the mock's default timing for transitions that name no curve
// (the pager label colour and the sheet's opacity).
const cssEase = [0.25, 0.1, 0.25, 1] as const;

interface Box {
  x: number;
  width: number;
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

function DockPageButton({
  label,
  index,
  active,
  onPress,
  onLayout,
}: {
  label: string;
  index: number;
  active: SharedValue<number>;
  onPress: () => void;
  onLayout: (event: LayoutChangeEvent) => void;
}) {
  const textStyle = useAnimatedStyle(() => ({
    color: withTiming(active.value === index ? '#11121c' : rd.dim, {
      duration: 200,
      easing: Easing.bezier(...cssEase),
    }),
  }));

  return (
    <Pressable
      style={styles.pageButton}
      onPress={onPress}
      onLayout={onLayout}
      accessibilityRole="tab"
      accessibilityLabel={label}
    >
      <Animated.Text style={[styles.pageLabel, textStyle]}>{label}</Animated.Text>
    </Pressable>
  );
}

function PlusButton({ onPress }: { onPress: () => void }) {
  const scale = useSharedValue(1);
  const pressedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const press = (to: number) => {
    scale.value = withTiming(to, {
      duration: 300,
      easing: Easing.bezier(...curves.spring),
    });
  };

  return (
    <AnimatedPressable
      style={[styles.plus, pressedStyle]}
      onPress={onPress}
      onPressIn={() => press(0.9)}
      onPressOut={() => press(1)}
      accessibilityRole="button"
      accessibilityLabel="Start something"
    >
      <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
        <Path
          d="M12 5v14M5 12h14"
          stroke="#11121c"
          strokeWidth={2.4}
          strokeLinecap="round"
        />
      </Svg>
    </AnimatedPressable>
  );
}

export function Dock() {
  // The mock's 16 dp sits above the screen edge; on a phone that edge is the top of the system bar.
  const insets = useSafeAreaInsets();
  const covered = useOverlayOpen();
  const shell = useShell();
  const { page } = shell;
  const [boxes, setBoxes] = useState<(Box | null)[]>([null, null, null]);

  const active = useDerivedValue(() => Math.round(page.value));

  const highlightStyle = useAnimatedStyle(() => {
    const f = Math.min(2, Math.max(0, page.value));
    const i = Math.min(PAGES.length - 2, Math.floor(f));
    const t = f - i;
    const a = boxes[i];
    const b = boxes[i + 1];
    if (!a || !b) return { left: 0, width: 0 };
    return {
      left: a.x + (b.x - a.x) * t,
      width: a.width + (b.width - a.width) * t,
    };
  });

  const setBox = (index: number) => (event: LayoutChangeEvent) => {
    const { x, width } = event.nativeEvent.layout;
    setBoxes((previous) => {
      const current = previous[index];
      if (current && current.x === x && current.width === width) return previous;
      const next = [...previous];
      next[index] = { x, width };
      return next;
    });
  };

  // Sheets and the search overlay sit over the page; the dock steps out of their way.
  if (covered) return null;

  return (
    <View
      style={[styles.dock, { bottom: 16 + insets.bottom }]}
      pointerEvents="box-none"
    >
      <View style={styles.pager}>
        <View style={styles.pagerInner}>
          <Animated.View style={[styles.highlight, highlightStyle]} />
          {PAGES.map((label, index) => (
            <DockPageButton
              key={label}
              label={label}
              index={index}
              active={active}
              onPress={() => shell.goTo(index as PageIndex)}
              onLayout={setBox(index)}
            />
          ))}
        </View>
      </View>
      <PlusButton onPress={() => shell.openPlus()} />
    </View>
  );
}

const styles = StyleSheet.create({
  dock: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 16,
    zIndex: 6,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 10,
  },
  pager: {
    height: 46,
    flexDirection: 'row',
    padding: 4,
    borderRadius: 14,
    backgroundColor: rd.card,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  pagerInner: {
    height: 36,
    flexDirection: 'row',
    position: 'relative',
  },
  highlight: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    borderRadius: 10,
    backgroundColor: '#e9e7f3',
    zIndex: 0,
  },
  pageButton: {
    height: 36,
    paddingHorizontal: 14,
    zIndex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pageLabel: {
    fontFamily: fontFamilies.medium,
    fontSize: 13.5,
    lineHeight: 18,
    textAlign: 'center',
  },
  plus: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: '#e9e7f3',
    alignItems: 'center',
    justifyContent: 'center',
  },
});

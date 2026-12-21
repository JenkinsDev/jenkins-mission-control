import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Line, Path, Rect } from 'react-native-svg';

import { useCallouts } from '../app/hooks';
import { useShell, type PageIndex } from '../app/shell';
import { countOpenDecisions } from '../screens/callouts/lanes';
import { useMachineSelection } from '../screens/machines/selection';
import { fontFamilies } from './theme';
import { curves, rd } from './tokens';
import { useOverlayOpen } from './page';

// The r32 dock: Lucide icons at stroke 1.75 (bot, megaphone, monitor, square-kanban), in
// page order. The names stay as accessibility labels.
const PAGES = [
  {
    label: 'Agents',
    paths: [
      'M12 8V4H8',
      'M2 14h2',
      'M20 14h2',
      'M15 13v2',
      'M9 13v2',
    ],
    rects: [{ x: 4, y: 8, width: 16, height: 12, rx: 2 }],
    lines: [],
  },
  {
    label: 'Callouts',
    paths: ['m3 11 18-5v12L3 14v-3z', 'M11.6 16.8a3 3 0 1 1-5.8-1.6'],
    rects: [],
    lines: [],
  },
  {
    label: 'Environments',
    paths: [],
    rects: [{ x: 2, y: 3, width: 20, height: 14, rx: 2 }],
    lines: [
      { x1: 8, x2: 16, y1: 21, y2: 21 },
      { x1: 12, x2: 12, y1: 17, y2: 21 },
    ],
  },
  {
    label: 'Kanban',
    paths: ['M8 7v7', 'M12 7v4', 'M16 7v9'],
    rects: [{ x: 3, y: 3, width: 18, height: 18, rx: 2 }],
    lines: [],
  },
] as const;

const CALLOUTS_PAGE = 1;
const BUTTON_WIDTH = 56;

// CSS `ease`, the mock's default timing for transitions that name no curve
// (the icon colour).
const cssEase = [0.25, 0.1, 0.25, 1] as const;

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

function PageIcon({ page, color }: { page: (typeof PAGES)[number]; color: string }) {
  const common = {
    fill: 'none',
    stroke: color,
    strokeWidth: 1.75,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  };
  return (
    <Svg width={22} height={22} viewBox="0 0 24 24">
      {page.rects.map((r, i) => (
        <Rect key={`r${i}`} {...r} {...common} />
      ))}
      {page.lines.map((l, i) => (
        <Line key={`l${i}`} {...l} {...common} />
      ))}
      {page.paths.map((d, i) => (
        <Path key={`p${i}`} d={d} {...common} />
      ))}
    </Svg>
  );
}

function DockPageButton({
  page,
  index,
  active,
  badge,
  onPress,
}: {
  page: (typeof PAGES)[number];
  index: number;
  active: SharedValue<number>;
  badge: number;
  onPress: () => void;
}) {
  // The mock fades the icon's colour from dim to text over 200 ms. Two drawings, one in
  // each colour, cross-fade to the same effect.
  const onStyle = useAnimatedStyle(() => ({
    opacity: withTiming(active.value === index ? 1 : 0, {
      duration: 200,
      easing: Easing.bezier(...cssEase),
    }),
  }));

  return (
    <Pressable
      style={styles.pageButton}
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityLabel={
        badge > 0 ? `${page.label}, ${badge} open decision${badge === 1 ? '' : 's'}` : page.label
      }
    >
      <PageIcon page={page} color={rd.dim} />
      <Animated.View style={[styles.iconOn, onStyle]}>
        <PageIcon page={page} color={rd.text} />
      </Animated.View>
      {badge > 0 ? (
        <View style={styles.badge} pointerEvents="none">
          <Text style={styles.badgeText}>{badge}</Text>
        </View>
      ) : null}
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
  const callouts = useCallouts();
  const { choice } = useMachineSelection();
  const openDecisions = useMemo(
    () => countOpenDecisions(callouts, choice),
    [callouts, choice],
  );

  const active = useDerivedValue(() => Math.round(page.value));

  // The pill follows the pager while you swipe, on the UI thread.
  const highlightStyle = useAnimatedStyle(() => {
    const f = Math.min(PAGES.length - 1, Math.max(0, page.value));
    return { transform: [{ translateX: f * BUTTON_WIDTH }] };
  });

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
          {PAGES.map((entry, index) => (
            <DockPageButton
              key={entry.label}
              page={entry}
              index={index}
              active={active}
              badge={index === CALLOUTS_PAGE ? openDecisions : 0}
              onPress={() => shell.goTo(index as PageIndex)}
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
    height: 48,
    flexDirection: 'row',
    padding: 4,
    borderRadius: 24,
    backgroundColor: rd.card,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  pagerInner: {
    height: 38,
    flexDirection: 'row',
    position: 'relative',
  },
  highlight: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    width: BUTTON_WIDTH,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.12)',
    zIndex: 0,
  },
  pageButton: {
    width: BUTTON_WIDTH,
    height: 38,
    zIndex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconOn: {
    position: 'absolute',
    left: 17,
    top: 8,
    width: 22,
    height: 22,
  },
  // The mock's badge is 17 tall at left 31, top 3, with a 2 dp ring in the pager's colour
  // drawn by box-shadow. Here the ring is a border, so the box grows by 2 on each side.
  badge: {
    position: 'absolute',
    left: 29,
    top: 1,
    minWidth: 21,
    height: 21,
    paddingHorizontal: 5,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: 'rgb(17,18,30)',
    backgroundColor: rd.needs,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 11,
    lineHeight: 17,
    color: '#2a0d14',
    textAlign: 'center',
  },
  // Round 32: a 48 circle. The icon (22, stroke 2.4, #11121c) and the press scale stay.
  plus: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#e9e7f3',
    alignItems: 'center',
    justifyContent: 'center',
  },
});

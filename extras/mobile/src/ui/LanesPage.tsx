import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import {
  PanResponder,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
} from 'react-native';
import type { SharedValue } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { LaneBar, type LaneBarLabel } from './LaneBar';
import { fontFamilies } from './theme';
import { rd } from './tokens';

const GAP = 14;
const EDGE = 14;
const LANE_INSET = 30;
// The big-count lane header below its top line: the count's line plus its padding.
const LHEAD_HEIGHT = 36;

/** The mock's 360 wide phone gives a 302 wide lane, the same rule as Kanban's columns. */
function laneWidthFor(width: number): number {
  return width - EDGE * 2 - LANE_INSET;
}

export interface LanesPageLane {
  key: string;
  title: string;
  color: string;
  count: number;
  content: ReactNode;
  /** Draws the desktop Inbox header: a large count above the lane name. */
  largeCount?: boolean;
  /** The large count's colour. Defaults to the lane colour. */
  countColor?: string;
}

export interface LanesPageProps {
  title: string;
  lanes: readonly LanesPageLane[];
  labels: readonly LaneBarLabel[];
  /** Pulling right from the first lane. */
  onPullPastStart?: () => void;
  /** Pulling left from the last lane. */
  onPullPastEnd?: () => void;
  /** Gets the vertical offset of the lane in view, for the Aurora. */
  scrollY?: SharedValue<number>;
  /** Buttons drawn at the right of the title row. */
  actions?: ReactNode;
}

/**
 * A page of lanes that swipe sideways, with the colour bar as their tabs (round 31 design B,
 * with round 32's page title). Agents and Callouts are built on it. The app pager is off on
 * these pages, so pulling past an edge lane hands the swipe to the next page.
 */
export function LanesPage({
  title,
  lanes,
  labels,
  onPullPastStart,
  onPullPastEnd,
  scrollY,
  actions,
}: LanesPageProps) {
  const { width } = useWindowDimensions();
  // The mock has no status bar: its top offsets start below the phone's.
  const insets = useSafeAreaInsets();
  const laneWidth = laneWidthFor(width);
  const step = laneWidth + GAP;
  const last = lanes.length - 1;

  const scrollRef = useRef<ScrollViewInstance>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(0);
  const reportedRef = useRef(0);
  const goingRef = useRef<number | null>(null);
  const atFirstRef = useRef(true);
  const atLastRef = useRef(last === 0);
  // Each lane's own vertical offset. The Aurora follows the lane in view.
  const laneOffsets = useRef<number[]>([]);
  const handlers = useRef({ onPullPastStart, onPullPastEnd, scrollY });
  handlers.current = { onPullPastStart, onPullPastEnd, scrollY };

  const settle = (next: number) => {
    reportedRef.current = next;
    atFirstRef.current = next === 0;
    atLastRef.current = next === last;
    const target = handlers.current.scrollY;
    if (target) target.value = laneOffsets.current[next] ?? 0;
    setActiveIndex(next);
  };

  const report = (offsetX: number) => {
    const next = Math.min(last, Math.max(0, Math.round(offsetX / step)));
    if (goingRef.current !== null) {
      if (next !== goingRef.current) return;
      goingRef.current = null;
      settle(next);
      return;
    }
    if (next !== reportedRef.current) settle(next);
  };
  const onLanesScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    report(event.nativeEvent.contentOffset.x);
  };
  const onSelectLane = (index: number) => {
    const next = Math.min(last, Math.max(0, index));
    goingRef.current = next === reportedRef.current ? null : next;
    settle(next);
    scrollRef.current?.scrollTo({ x: next * step, y: 0, animated: true });
  };
  const onLaneScroll = (index: number, event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const y = event.nativeEvent.contentOffset.y;
    laneOffsets.current[index] = y;
    const target = handlers.current.scrollY;
    if (target && index === reportedRef.current) target.value = y;
  };

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        // The same thresholds Kanban uses to hand a right pull from its first column back.
        onMoveShouldSetPanResponderCapture: (_, gesture) => {
          if (Math.abs(gesture.dx) <= Math.abs(gesture.dy) * 1.2) return false;
          const { onPullPastStart: start, onPullPastEnd: end } = handlers.current;
          if (start && atFirstRef.current && gesture.dx > 12) return true;
          if (end && atLastRef.current && gesture.dx < -12) return true;
          return false;
        },
        onPanResponderRelease: (_, gesture) => {
          const { onPullPastStart: start, onPullPastEnd: end } = handlers.current;
          if (start && atFirstRef.current && (gesture.dx > 50 || gesture.vx > 0.4)) start();
          else if (end && atLastRef.current && (gesture.dx < -50 || gesture.vx < -0.4)) end();
        },
      }),
    [],
  );

  const laneHeight = Math.max(0, viewportHeight - 10);

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={[styles.top, actions ? styles.topWithActions : null]}>
        <Text
          style={[styles.title, actions ? styles.titleWithActions : null]}
          numberOfLines={1}
          accessibilityRole="header"
        >
          {title}
        </Text>
        {actions ? <View style={styles.actions}>{actions}</View> : null}
      </View>
      <LaneBar lanes={lanes} labels={labels} activeIndex={activeIndex} onSelect={onSelectLane} />

      <View style={styles.lanesRoot} {...panResponder.panHandlers}>
        <ScrollView
          ref={scrollRef}
          horizontal
          style={styles.lanes}
          contentContainerStyle={styles.lanesContent}
          onLayout={(event: LayoutChangeEvent) =>
            setViewportHeight(event.nativeEvent.layout.height)
          }
          onScroll={onLanesScroll}
          scrollEventThrottle={16}
          onScrollBeginDrag={() => {
            goingRef.current = null;
          }}
          onMomentumScrollEnd={onLanesScroll}
          snapToInterval={step}
          decelerationRate="fast"
          showsHorizontalScrollIndicator={false}
        >
          {lanes.map((lane, index) => (
            <View key={lane.key} style={{ width: laneWidth, height: laneHeight }}>
              {lane.largeCount ? (
                <View style={[styles.lhead, { borderTopColor: lane.color }]}>
                  {/* Sized in numbers: a percentage-sized Svg can come out narrower than the
                      lane on Android, so the gradient stopped short of the line above it. */}
                  <Svg
                    style={styles.lheadFill}
                    width={laneWidth}
                    height={LHEAD_HEIGHT}
                    pointerEvents="none"
                  >
                    <Defs>
                      <LinearGradient id={`lhead-${lane.key}`} x1="0" y1="0" x2="0" y2="1">
                        <Stop offset="0" stopColor={lane.color} stopOpacity={0.14} />
                        <Stop offset="1" stopColor={lane.color} stopOpacity={0} />
                      </LinearGradient>
                    </Defs>
                    <Rect
                      x="0"
                      y="0"
                      width={laneWidth}
                      height={LHEAD_HEIGHT}
                      fill={`url(#lhead-${lane.key})`}
                    />
                  </Svg>
                  <Text
                    style={[
                      styles.lheadCount,
                      { color: lane.countColor ?? lane.color },
                    ]}
                  >
                    {lane.count}
                  </Text>
                  <Text style={styles.lheadLabel} numberOfLines={1}>
                    {lane.title}
                  </Text>
                </View>
              ) : (
                <View style={styles.sect}>
                  <Text style={styles.sectTitle} numberOfLines={1}>
                    {lane.title}
                  </Text>
                  <Text style={styles.sectCount}>{lane.count}</Text>
                </View>
              )}
              <ScrollView
                style={styles.body}
                contentContainerStyle={styles.bodyContent}
                onScroll={(event) => onLaneScroll(index, event)}
                scrollEventThrottle={16}
                showsVerticalScrollIndicator={false}
              >
                {lane.content}
              </ScrollView>
            </View>
          ))}
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  top: {
    paddingTop: 4,
    paddingHorizontal: 16,
    paddingBottom: 6,
  },
  topWithActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  titleWithActions: {
    flex: 1,
    minWidth: 0,
  },
  // The buttons are 44 tall, taller than the title's line. The negative margins keep the
  // row the title's height, and line the icon up with the page edge.
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginVertical: -5,
    marginRight: -10,
  },
  title: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 26,
    lineHeight: 34,
    letterSpacing: -0.3,
    color: rd.text,
  },
  lanesRoot: {
    flex: 1,
    minHeight: 0,
  },
  lanes: {
    flex: 1,
    minHeight: 0,
  },
  lanesContent: {
    paddingTop: 10,
    paddingHorizontal: EDGE,
    gap: GAP,
  },
  lhead: {
    position: 'relative',
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
    height: LHEAD_HEIGHT + 2,
    marginBottom: 6,
    paddingTop: 4,
    paddingHorizontal: 4,
    borderTopWidth: 2,
  },
  lheadFill: {
    position: 'absolute',
    top: 0,
    left: 0,
  },
  lheadCount: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 24,
    lineHeight: 28,
    fontVariant: ['tabular-nums'],
  },
  lheadLabel: {
    flexShrink: 1,
    fontFamily: fontFamilies.semiBold,
    fontSize: 15,
    lineHeight: 20,
    color: rd.muted,
  },
  sect: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
    marginTop: 8,
    marginHorizontal: 2,
    marginBottom: 10,
  },
  sectTitle: {
    flexShrink: 1,
    fontFamily: fontFamilies.semiBold,
    fontSize: 22,
    lineHeight: 28,
    letterSpacing: -0.2,
    color: rd.text,
  },
  sectCount: {
    fontFamily: fontFamilies.medium,
    fontSize: 13,
    lineHeight: 17,
    letterSpacing: -0.2,
    color: rd.faint,
  },
  body: {
    flex: 1,
  },
  bodyContent: {
    // Room for the floating dock.
    paddingBottom: 110,
    gap: 8,
  },
});

import { memo } from 'react';
import {
  Dimensions,
  StyleSheet,
  useWindowDimensions,
  View,
  type GestureResponderEvent,
} from 'react-native';
import { makeMutable, useDerivedValue } from 'react-native-reanimated';
import { useIsFocused } from '@react-navigation/native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { useBackground } from '../app/background-store';
import { useShell } from '../app/shell';
import {
  BackgroundCanvas,
  type BackgroundFinger,
  type BackgroundTap,
  type BackgroundTouch,
} from './background/BackgroundCanvas';

// How far the light drifts per page while you swipe between pages, in shader units
// (the screen is about 1.1 wide). It follows the finger, slower than the pages.
const PAN_PER_PAGE = 0.18;
// Scrolling this far down Home, in dp, takes the light all the way to its scrolled look.
const SCROLL_RANGE = 400;
// A tap is a touch lifted within this many ms that moved less than TAP_SLOP dp.
const TAP_MS = 300;
const TAP_SLOP = 8;

// The finger on the screen, shared by the root's touch handlers and the background.
const touch: BackgroundTouch = {
  finger: makeMutable<BackgroundFinger>({ x: 0.5, y: 0.5, down: false }),
  tap: makeMutable<BackgroundTap>({ x: 0.5, y: 0.5, at: 0 }),
};

// Where and when the current touch began, in dp from the top left and as a share of the screen.
let start: { pageX: number; pageY: number; x: number; y: number; at: number; moved: boolean } | null = null;

function shareOf(event: GestureResponderEvent): { x: number; y: number } {
  const { width, height } = Dimensions.get('window');
  return {
    x: width > 0 ? event.nativeEvent.pageX / width : 0.5,
    y: height > 0 ? event.nativeEvent.pageY / height : 0.5,
  };
}

/**
 * Touch handlers for the root view under every page. They only watch: they never ask to
 * become the responder, so scrolling, page swipes, sheets and buttons work as before.
 */
export const backgroundTouchHandlers = {
  onTouchStart(event: GestureResponderEvent) {
    const p = shareOf(event);
    start = {
      pageX: event.nativeEvent.pageX,
      pageY: event.nativeEvent.pageY,
      x: p.x,
      y: p.y,
      at: Date.now(),
      moved: false,
    };
    touch.finger.value = { x: p.x, y: p.y, down: true };
  },
  onTouchMove(event: GestureResponderEvent) {
    const p = shareOf(event);
    if (
      start &&
      Math.hypot(event.nativeEvent.pageX - start.pageX, event.nativeEvent.pageY - start.pageY) >= TAP_SLOP
    ) {
      start.moved = true;
    }
    touch.finger.value = { x: p.x, y: p.y, down: true };
  },
  onTouchEnd(event: GestureResponderEvent) {
    const p = shareOf(event);
    // Another finger can still be down.
    const down = event.nativeEvent.touches.length > 0;
    if (start && !start.moved && Date.now() - start.at <= TAP_MS) {
      // The ring starts when the finger lifts, at the place it first touched.
      touch.tap.value = { x: start.x, y: start.y, at: Date.now() };
    }
    if (!down) start = null;
    touch.finger.value = { x: p.x, y: p.y, down };
  },
  onTouchCancel() {
    start = null;
    touch.finger.value = { ...touch.finger.value, down: false };
  },
};

// The top fade (the mock's .pscrim) is drawn by Home, under its orb card.

function Botfade() {
  return (
    <View style={styles.botfade} pointerEvents="none">
      <Svg
        style={StyleSheet.absoluteFill}
        width="100%"
        height="100%"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
      >
        <Defs>
          <LinearGradient id="aurora-botfade" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#0b0c14" stopOpacity={0} />
            <Stop offset="0.6" stopColor="#0b0c14" stopOpacity={1} />
            <Stop offset="1" stopColor="#0b0c14" stopOpacity={1} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100" height="100" fill="url(#aurora-botfade)" />
      </Svg>
    </View>
  );
}

/** The background chosen in Settings, full screen under every page. */
export const Aurora = memo(function Aurora() {
  const id = useBackground();
  // Under a stack screen (Settings, an agent, Machines) the light can't be seen, so it stops.
  const focused = useIsFocused();
  const { homeScrollY, page } = useShell();
  const { width, height } = useWindowDimensions();
  const scroll = useDerivedValue(() => homeScrollY.value / SCROLL_RANGE);
  const pan = useDerivedValue(() => page.value * PAN_PER_PAGE);

  return (
    <>
      <View style={styles.back} pointerEvents="none">
        <BackgroundCanvas
          id={id}
          width={width}
          height={height}
          scroll={scroll}
          pan={pan}
          touch={touch}
          active={focused}
        />
      </View>
      <Botfade />
    </>
  );
});

const styles = StyleSheet.create({
  back: {
    position: 'absolute',
    top: 0,
    left: 0,
    zIndex: 0,
  },
  botfade: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 110,
    zIndex: 5,
  },
});

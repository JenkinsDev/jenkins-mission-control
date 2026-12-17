import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { LayoutChangeEvent, StyleProp, ViewStyle } from 'react-native';
import { BackHandler, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { useCountOverlay, useKeyboardHeight } from './page';
import { SheetPortal } from './SheetHost';
import { fontFamilies } from './theme';
import { curves, rd } from './tokens';
import { useSheetDrag } from './useSheetDrag';

// The app's one bottom sheet, in the redesign's look. It draws in the full-screen sheet layer,
// slides up with the spring curve, and closes by tapping the dim, pulling the handle down or
// pressing Back. Each of those plays the slide out before onClose runs.

const SPRING = Easing.bezier(...curves.spring);
const CSS_EASE = Easing.bezier(0.25, 0.1, 0.25, 1);
const SLIDE_MS = 420;
const FADE_MS = 250;

export interface SheetProps {
  title?: string;
  children: ReactNode;
  onClose?: () => void;
  // Set to slide the sheet out; onClose runs when it is gone. For a sheet that closes itself,
  // such as after sending a reply.
  closing?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function Sheet({ title, children, onClose, closing = false, style }: SheetProps) {
  useCountOverlay(true);
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const keyboardHeight = useKeyboardHeight();
  const reduceMotion = useReducedMotion();
  const [rootHeight, setRootHeight] = useState(0);
  const [baseHeight, setBaseHeight] = useState(0);

  const fade = useSharedValue(0);
  const slide = useSharedValue(0);
  const drag = useSharedValue(0);
  const sheetHeight = useSharedValue(0);
  const startedRef = useRef(false);
  const closingRef = useRef(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const finishClose = useCallback(() => {
    onCloseRef.current?.();
  }, []);

  const requestClose = useCallback(() => {
    if (closingRef.current || !onCloseRef.current) return;
    closingRef.current = true;
    const slideMs = reduceMotion ? 0 : SLIDE_MS;
    fade.value = withTiming(0, { duration: reduceMotion ? 0 : FADE_MS, easing: CSS_EASE });
    slide.value = withTiming(0, { duration: slideMs, easing: SPRING }, (finished) => {
      'worklet';
      if (finished) scheduleOnRN(finishClose);
    });
  }, [fade, finishClose, reduceMotion, slide]);

  useEffect(() => {
    if (closing) requestClose();
  }, [closing, requestClose]);

  useEffect(() => {
    if (!onClose) return undefined;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      requestClose();
      return true;
    });
    return () => subscription.remove();
  }, [onClose, requestClose]);

  const dragHandlers = useSheetDrag(
    (dy) => {
      drag.value = dy;
    },
    requestClose,
    () => {
      drag.value = withTiming(0, { duration: 260, easing: CSS_EASE });
    },
  );

  const onLayoutSheet = (event: LayoutChangeEvent) => {
    const height = event.nativeEvent.layout.height;
    sheetHeight.value = height;
    if (!startedRef.current && height > 0) {
      startedRef.current = true;
      fade.value = withTiming(1, { duration: reduceMotion ? 0 : FADE_MS, easing: CSS_EASE });
      slide.value = withTiming(1, { duration: reduceMotion ? 0 : SLIDE_MS, easing: SPRING });
    }
  };

  const onLayoutRoot = (event: LayoutChangeEvent) => {
    const height = event.nativeEvent.layout.height;
    setRootHeight(height);
    setBaseHeight((previous) => Math.max(previous, height));
  };

  const sheetStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: sheetHeight.value * (1 - slide.value) + drag.value }],
  }));
  const dimStyle = useAnimatedStyle(() => ({ opacity: fade.value }));

  // When the window already shrank for the keyboard, lift only by what it didn't cover.
  const resizedBy = Math.max(0, baseHeight - rootHeight);
  const keyboardLift =
    keyboardHeight > 0 ? Math.max(0, keyboardHeight + insets.bottom - resizedBy) : 0;
  const maxSheetHeight = Math.max(
    180,
    Math.min(windowHeight * 0.86, windowHeight - insets.top - keyboardLift - 24),
  );

  return (
    <SheetPortal>
      <View style={styles.root} onLayout={onLayoutRoot}>
        <Animated.View style={[styles.dim, dimStyle]} pointerEvents="none" />
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={requestClose}
          disabled={!onClose}
          accessibilityRole={onClose ? 'button' : undefined}
          accessibilityLabel={onClose ? 'Close sheet' : undefined}
        />
        <View style={{ paddingBottom: keyboardLift }} pointerEvents="box-none">
          <Animated.View
            style={[styles.sheet, { maxHeight: maxSheetHeight }, sheetStyle, style]}
            onLayout={onLayoutSheet}
          >
            <View style={styles.handleZone} {...dragHandlers}>
              <View style={styles.grab} />
            </View>
            <ScrollView
              style={styles.scroll}
              contentContainerStyle={[styles.content, { paddingBottom: 26 + insets.bottom }]}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              bounces={false}
            >
              {title ? <Text style={styles.title}>{title}</Text> : null}
              {children}
            </ScrollView>
          </Animated.View>
        </View>
      </View>
    </SheetPortal>
  );
}

const styles = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFill,
    zIndex: 25,
    justifyContent: 'flex-end',
  },
  dim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(6,7,12,0.6)',
  },
  sheet: {
    width: '100%',
    backgroundColor: '#12131f',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.08)',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    overflow: 'hidden',
  },
  // The mock's 10 dp top padding and the grab's 12 dp margin, as one drag target.
  handleZone: {
    paddingTop: 10,
    paddingBottom: 12,
    alignItems: 'center',
  },
  grab: {
    width: 40,
    height: 5,
    borderRadius: 3,
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  scroll: {
    flexGrow: 0,
    flexShrink: 1,
  },
  content: {
    paddingHorizontal: 18,
  },
  title: {
    marginBottom: 10,
    fontFamily: fontFamilies.semiBold,
    fontSize: 20,
    lineHeight: 26,
    color: rd.text,
  },
});

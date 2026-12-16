import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { LayoutChangeEvent, StyleProp, ViewStyle } from 'react-native';
import {
  AccessibilityInfo,
  Animated,
  BackHandler,
  Easing,
  Keyboard,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useCountOverlay } from './page';
import { colors, radii, spacing, typography } from './theme';

const HANDLE_HEIGHT = 30;
const BOTTOM_SPACE = spacing.x24;
const SLIDE_MS = 220;

export interface SheetProps {
  title?: string;
  children: ReactNode;
  onClose?: () => void;
  style?: StyleProp<ViewStyle>;
}

export function Sheet({ title, children, onClose, style }: SheetProps) {
  useCountOverlay(true);
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const [rootHeight, setRootHeight] = useState(0);
  const [baseHeight, setBaseHeight] = useState(0);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [sheetHeight, setSheetHeight] = useState(0);
  const [reduceMotion, setReduceMotion] = useState<boolean | null>(null);
  const progress = useRef(new Animated.Value(0)).current;
  const dragY = useRef(new Animated.Value(0)).current;
  const startedRef = useRef(false);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (mounted) setReduceMotion(enabled);
      })
      .catch(() => {
        if (mounted) setReduceMotion(false);
      });
    const subscription = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      setReduceMotion,
    );
    return () => {
      mounted = false;
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', (event) => {
      setKeyboardHeight(event.endCoordinates.height);
    });
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardHeight(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  useEffect(() => {
    if (!onClose) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => subscription.remove();
  }, [onClose]);

  useEffect(() => {
    if (reduceMotion === null || sheetHeight === 0 || startedRef.current) return;
    startedRef.current = true;
    if (reduceMotion) {
      progress.setValue(1);
      return;
    }
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: SLIDE_MS,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [progress, reduceMotion, sheetHeight]);

  useEffect(() => {
    if (reduceMotion === true && startedRef.current) {
      progress.stopAnimation();
      progress.setValue(1);
    }
  }, [progress, reduceMotion]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => closeRef.current !== undefined,
        onMoveShouldSetPanResponder: (_, gesture) =>
          closeRef.current !== undefined &&
          gesture.dy > 4 &&
          Math.abs(gesture.dy) > Math.abs(gesture.dx),
        onPanResponderMove: (_, gesture) => {
          if (gesture.dy > 0) dragY.setValue(gesture.dy);
        },
        onPanResponderRelease: (_, gesture) => {
          const shouldClose = gesture.dy > 80 || gesture.vy > 0.8;
          if (shouldClose) closeRef.current?.();
          Animated.timing(dragY, {
            toValue: 0,
            duration: reduceMotion ? 0 : 180,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }).start();
        },
        onPanResponderTerminate: () => {
          Animated.timing(dragY, {
            toValue: 0,
            duration: reduceMotion ? 0 : 180,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }).start();
        },
      }),
    [dragY, reduceMotion],
  );

  const onLayoutRoot = (event: LayoutChangeEvent) => {
    const height = event.nativeEvent.layout.height;
    setRootHeight(height);
    setBaseHeight((previous) => Math.max(previous, height));
  };

  const onLayoutSheet = (event: LayoutChangeEvent) => {
    const height = event.nativeEvent.layout.height;
    setSheetHeight((previous) => (previous === height ? previous : height));
  };

  const resizedBy = Math.max(0, baseHeight - rootHeight);
  const keyboardLift =
    keyboardHeight > 0
      ? Math.max(0, keyboardHeight + insets.bottom - resizedBy)
      : 0;
  const bottomPad = BOTTOM_SPACE + insets.bottom;
  const maxSheetHeight = Math.max(
    180,
    windowHeight - insets.top - keyboardLift - spacing.x24,
  );
  const maxScrollHeight = Math.max(120, maxSheetHeight - HANDLE_HEIGHT - bottomPad);
  const slide = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [Math.max(sheetHeight, 320), 0],
  });
  const translateY = Animated.add(slide, dragY);

  return (
    <View style={styles.overlayRoot} onLayout={onLayoutRoot}>
      <Animated.View style={[styles.dim, { opacity: progress }]} pointerEvents="none" />
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={onClose}
        disabled={!onClose}
        accessibilityRole={onClose ? 'button' : undefined}
        accessibilityLabel={onClose ? 'Close sheet' : undefined}
      />
      <View style={[styles.lift, { paddingBottom: keyboardLift }]} pointerEvents="box-none">
        <Animated.View
          style={[
            styles.sheet,
            {
              paddingBottom: bottomPad,
              maxHeight: maxSheetHeight,
              transform: [{ translateY }],
            },
            style,
          ]}
          onLayout={onLayoutSheet}
        >
          <View style={styles.handleZone} {...panResponder.panHandlers}>
            <View style={styles.handle} />
          </View>
          <ScrollView
            style={{ maxHeight: maxScrollHeight }}
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {title ? <Text style={styles.title}>{title}</Text> : null}
            {children}
          </ScrollView>
        </Animated.View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlayRoot: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'flex-end',
  },
  dim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.overlay,
  },
  lift: {
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: colors.sheet,
    borderTopWidth: 1,
    borderColor: colors.sheetBorder,
    borderTopLeftRadius: radii.sheet,
    borderTopRightRadius: radii.sheet,
    paddingTop: spacing.x4,
  },
  handleZone: {
    height: HANDLE_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: radii.handle,
    backgroundColor: colors.sheetHandle,
  },
  content: {
    paddingHorizontal: spacing.x16,
  },
  title: {
    ...typography.sheetTitle,
    marginTop: spacing.x4,
    marginBottom: 14,
  },
});

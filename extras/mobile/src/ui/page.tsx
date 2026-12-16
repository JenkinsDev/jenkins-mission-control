import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Keyboard, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { spacing } from './theme';

const TabBarHeight = createContext(0);
export const TabBarHeightProvider = TabBarHeight.Provider;

/**
 * Padding for a page's scrolling content. The list itself fills the screen, so
 * content passes under the status bar and the tab bar and never stops short.
 */
export function usePageInsets(): { paddingTop: number; paddingBottom: number } {
  const safe = useSafeAreaInsets();
  const tabBar = useContext(TabBarHeight);
  return { paddingTop: safe.top, paddingBottom: (tabBar || safe.bottom) + spacing.x16 };
}

/** True under the tab bar, which already covers the bottom edge. */
export function useInTabs(): boolean {
  return useContext(TabBarHeight) > 0;
}

let overlays = 0;
const listeners = new Set<() => void>();
function changeOverlays(by: number) {
  overlays += by;
  for (const listener of listeners) listener();
}

/** Sheets and dialogs call this, so the tab bar can step aside for them. */
export function useCountOverlay(open: boolean): void {
  useEffect(() => {
    if (!open) return;
    changeOverlays(1);
    return () => changeOverlays(-1);
  }, [open]);
}

export function useOverlayOpen(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => overlays > 0,
  );
}

export function useKeyboardHeight(): number {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', (event) =>
      setHeight(event.endCoordinates.height),
    );
    const hide = Keyboard.addListener('keyboardDidHide', () => setHeight(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return height;
}

/** Shrinks its content to stay above the keyboard, so a focused field stays in view. */
export function KeyboardSpace({ children }: { children: ReactNode }) {
  const safe = useSafeAreaInsets();
  const keyboard = useKeyboardHeight();
  const tallest = useRef(0);
  const [height, setHeight] = useState(0);
  const onLayout = (event: LayoutChangeEvent) => {
    const next = event.nativeEvent.layout.height;
    tallest.current = Math.max(tallest.current, next);
    setHeight(next);
  };
  const resizedBy = Math.max(0, tallest.current - height);
  const lift = keyboard > 0 ? Math.max(0, keyboard + safe.bottom - resizedBy) : 0;
  return (
    <View style={[styles.fill, { paddingBottom: lift }]} onLayout={onLayout}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });

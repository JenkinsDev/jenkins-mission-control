import { useEffect } from 'react';
import { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

/** Slides a page in from the side whenever `page` changes. Call `leave` just before. */
export function useSlide(page: string) {
  const shown = useSharedValue(1);
  const side = useSharedValue(1);
  useEffect(() => {
    shown.value = withTiming(1, { duration: 280, easing: Easing.out(Easing.cubic) });
  }, [page, shown]);
  const style = useAnimatedStyle(() => ({
    opacity: shown.value,
    transform: [{ translateX: (1 - shown.value) * 56 * side.value }],
  }));
  return {
    style,
    leave: (next: 1 | -1) => {
      side.value = next;
      shown.value = 0;
    },
  };
}

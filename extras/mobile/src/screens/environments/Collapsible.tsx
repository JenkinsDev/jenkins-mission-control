import { useEffect, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { curves } from '../../ui';

const DURATION = 450;
const SPRING = Easing.bezier(
  curves.spring[0],
  curves.spring[1],
  curves.spring[2],
  curves.spring[3],
);
// Open and settled: no limit, so the content (a space inside Spaces, say) can grow freely.
const UNLIMITED = 100000;

export interface CollapsibleProps {
  open: boolean;
  /** The mock's grid tracks keep the child's own padding when closed. */
  collapsedHeight?: number;
  children: ReactNode;
}

// The mock animates grid-template-rows 0fr -> 1fr with the spring curve. Here the outer
// view's height is held between minHeight and maxHeight and animated.
//
// While closed and while opening, the content is laid out on its own (absolute), so it
// always measures its full height even though the outer view is shut. Once open, and while
// closing, it sits in the normal flow, so it can grow and the outer view follows it.
export function Collapsible({ open, collapsedHeight = 0, children }: CollapsibleProps) {
  const [inFlow, setInFlow] = useState(open);
  const inFlowRef = useRef(open);
  inFlowRef.current = inFlow;
  const min = useSharedValue(open ? 0 : collapsedHeight);
  const max = useSharedValue(open ? UNLIMITED : collapsedHeight);
  const contentHeight = useRef(0);
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const full = contentHeight.current;
    const timing = { duration: DURATION, easing: SPRING };
    if (open) {
      min.value = collapsedHeight;
      max.value = collapsedHeight;
      min.value = withTiming(full, timing);
      max.value = withTiming(full, timing, (finished) => {
        if (finished) scheduleOnRN(setInFlow, true);
      });
    } else {
      // From open and settled, start at the full height. Closed while still opening, start
      // from wherever that animation has got to.
      if (inFlowRef.current) {
        min.value = 0;
        max.value = full;
      }
      min.value = withTiming(collapsedHeight, timing);
      max.value = withTiming(collapsedHeight, timing, (finished) => {
        if (finished) scheduleOnRN(setInFlow, false);
      });
    }
  }, [open, collapsedHeight, min, max]);

  // Back in the flow and still open: lift the limits so the content sets the height.
  useEffect(() => {
    if (inFlow && open) {
      min.value = 0;
      max.value = UNLIMITED;
    } else if (!inFlow && !open) {
      min.value = collapsedHeight;
      max.value = collapsedHeight;
    }
  }, [inFlow, open, collapsedHeight, min, max]);

  const animatedStyle = useAnimatedStyle(() => ({
    minHeight: min.value,
    maxHeight: max.value,
  }));

  return (
    <Animated.View style={[styles.clip, animatedStyle]}>
      <View
        style={inFlow ? null : styles.apart}
        onLayout={(event) => {
          contentHeight.current = event.nativeEvent.layout.height;
        }}
      >
        {children}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  clip: {
    overflow: 'hidden',
  },
  apart: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
});

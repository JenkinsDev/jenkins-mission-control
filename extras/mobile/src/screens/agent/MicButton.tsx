import { useEffect } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";

import { curves, rd } from "../../ui";

const PULSE_MS = 1200;

function MicIcon({ color }: { color: string }) {
  return (
    <Svg
      width={18}
      height={18}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <Path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
      <Path d="M19 10v2a7 7 0 0 1-14 0v-2" />
      <Path d="M12 19v3" />
    </Svg>
  );
}

export function MicButton({ listening, onPress }: { listening: boolean; onPress: () => void }) {
  const reduceMotion = useReducedMotion();
  const pulse = useSharedValue(0);

  useEffect(() => {
    if (listening && !reduceMotion) {
      pulse.value = 0;
      pulse.value = withRepeat(
        withTiming(1, { duration: PULSE_MS, easing: Easing.bezier(...curves.ease) }),
        -1,
        false,
      );
    } else {
      cancelAnimation(pulse);
      pulse.value = 0;
    }
  }, [listening, reduceMotion, pulse]);

  const haloStyle = useAnimatedStyle(() => ({
    opacity: 0.4 * (1 - pulse.value),
    transform: [{ scale: 1 + 0.3 * pulse.value }],
  }));

  return (
    <View style={styles.wrap}>
      {listening ? <Animated.View pointerEvents="none" style={[styles.halo, haloStyle]} /> : null}
      <Pressable
        style={({ pressed }) => [
          styles.round,
          listening ? styles.live : styles.idle,
          pressed ? styles.pressed : null,
        ]}
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={listening ? "Stop listening" : "Speak a message"}
        accessibilityState={{ selected: listening }}
      >
        <MicIcon color={listening ? "#11121c" : rd.muted} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    width: 38,
    height: 38,
    marginBottom: 3,
  },
  halo: {
    position: "absolute",
    top: 0,
    left: 0,
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: rd.needs,
  },
  round: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
  },
  idle: {
    backgroundColor: "rgba(255,255,255,0.08)",
  },
  live: {
    backgroundColor: rd.needs,
  },
  pressed: {
    opacity: 0.7,
  },
});

import { memo } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg";

/** Round 30's soft light at the top of the chat: blue on the left, rose on the right. */
export const ChatGlow = memo(function ChatGlow() {
  return (
    <View style={styles.glow} pointerEvents="none">
      <Svg width="100%" height="100%">
        <Defs>
          <RadialGradient id="blue" cx="30%" cy="-10%" rx="120%" ry="80%">
            <Stop offset="0" stopColor="#6f95ec" stopOpacity={0.28} />
            <Stop offset="0.6" stopColor="#6f95ec" stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id="rose" cx="90%" cy="0%" rx="90%" ry="60%">
            <Stop offset="0" stopColor="#a8465e" stopOpacity={0.18} />
            <Stop offset="0.6" stopColor="#a8465e" stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#blue)" />
        <Rect width="100%" height="100%" fill="url(#rose)" />
      </Svg>
    </View>
  );
});

const styles = StyleSheet.create({
  glow: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: 300,
  },
});

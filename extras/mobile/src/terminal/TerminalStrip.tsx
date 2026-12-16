import { memo, useCallback, useRef } from "react";
import {
  PanResponder,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";

import { colors, radii, spacing } from "../ui";
import { TerminalView } from "./TerminalView";
import type { TailInfo } from "./textTail";

export interface TerminalStripProps {
  environment: string;
  terminal: string;
  online: boolean;
  placeholderText?: string;
  blocked: boolean;
  initialCols?: number | null;
  initialRows?: number | null;
  trackPrompt?: boolean;
  onTail?: (info: TailInfo) => void;
  onExpand: () => void;
}

const HANDLE_ZONE = 26;
/** Enough for a question with its options and the hint line under them. */
const PROMPT_ROWS = 14;

export const TerminalStrip = memo(function TerminalStrip({
  environment,
  terminal,
  online,
  placeholderText,
  blocked,
  initialCols,
  initialRows,
  trackPrompt,
  onTail,
  onExpand,
}: TerminalStripProps) {
  const { height: windowHeight } = useWindowDimensions();
  const onExpandRef = useRef(onExpand);
  onExpandRef.current = onExpand;

  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, gesture) =>
        gesture.dy < -10 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
      onPanResponderRelease: (_, gesture) => {
        if (gesture.dy < -24 || gesture.vy < -0.4) onExpandRef.current();
      },
    }),
  ).current;

  const expand = useCallback(() => onExpandRef.current(), []);

  const rows = blocked ? PROMPT_ROWS : 1;
  const wanted = 42 + rows * 18;
  const height = Math.min(wanted, Math.max(60, Math.round(windowHeight * 0.5)));
  const terminalHeight = Math.max(34, height - HANDLE_ZONE);

  return (
    <View style={[styles.strip, { height }]} {...panResponder.panHandlers}>
      <Pressable
        style={styles.press}
        onPress={expand}
        accessibilityRole="button"
        accessibilityLabel="Show the terminal"
        accessibilityHint="Opens the full terminal"
      >
        <View style={styles.handle} />
        <View style={[styles.termWrap, { height: terminalHeight }]} pointerEvents="none">
          <TerminalView
            environment={environment}
            terminal={terminal}
            mode="watch"
            online={online}
            placeholderText={placeholderText}
            initialCols={initialCols}
            initialRows={initialRows}
            trackPrompt={trackPrompt}
            onTail={onTail}
            style={styles.view}
          />
        </View>
      </Pressable>
    </View>
  );
});

const styles = StyleSheet.create({
  strip: {
    marginHorizontal: spacing.screenEdge,
    borderRadius: radii.strip,
    backgroundColor: colors.terminal,
    borderWidth: 1,
    borderColor: colors.panelBorder,
    paddingTop: 6,
    paddingBottom: 4,
    paddingHorizontal: 6,
    overflow: "hidden",
  },
  press: {
    flex: 1,
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: radii.handle,
    backgroundColor: colors.sheetHandle,
    alignSelf: "center",
    marginBottom: 7,
  },
  termWrap: {
    width: "100%",
  },
  view: {
    flex: 1,
  },
});

import { memo } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { TerminalView, type TailInfo } from "../../terminal";
import { colors } from "../../ui";

export interface TerminalOnlyProps {
  environment: string;
  terminal: string;
  online: boolean;
  placeholderText?: string;
  initialCols?: number | null;
  initialRows?: number | null;
  trackPrompt?: boolean;
  onTail?: (info: TailInfo) => void;
  onExpand: () => void;
}

export const TerminalOnly = memo(function TerminalOnly({
  environment,
  terminal,
  online,
  placeholderText,
  initialCols,
  initialRows,
  trackPrompt,
  onTail,
  onExpand,
}: TerminalOnlyProps) {
  return (
    <View style={styles.pane}>
      <Pressable
        style={styles.press}
        onPress={onExpand}
        accessibilityRole="button"
        accessibilityLabel="Use the terminal"
        accessibilityHint="Opens terminal control with the keyboard"
      >
        <View style={styles.fill} pointerEvents="none">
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
  pane: {
    flex: 1,
    minHeight: 0,
    backgroundColor: colors.terminal,
    overflow: "hidden",
  },
  press: {
    flex: 1,
  },
  fill: {
    flex: 1,
  },
  view: {
    flex: 1,
  },
});

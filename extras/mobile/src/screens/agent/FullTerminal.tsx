import { memo, useEffect, useRef } from "react";
import {
  AppState,
  BackHandler,
  PanResponder,
  Pressable,
  StyleSheet,
  View,
} from "react-native";

import { TerminalKeyBar, TerminalView, type TerminalViewHandle } from "../../terminal";
import { TitleBar, IconButton, colors, radii } from "../../ui";

export interface FullTerminalProps {
  environment: string;
  terminal: string;
  online: boolean;
  placeholderText?: string;
  title: string;
  machineName: string;
  initialCols?: number | null;
  initialRows?: number | null;
  onBack: () => void;
  onCollapse: () => void;
}

export const FullTerminal = memo(function FullTerminal({
  environment,
  terminal,
  online,
  placeholderText,
  title,
  machineName,
  initialCols,
  initialRows,
  onBack,
  onCollapse,
}: FullTerminalProps) {
  const viewRef = useRef<TerminalViewHandle>(null);
  const collapseRef = useRef(onCollapse);
  collapseRef.current = onCollapse;

  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      collapseRef.current();
      return true;
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (next) => {
      if (next !== "active") collapseRef.current();
    });
    return () => subscription.remove();
  }, []);

  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, gesture) =>
        gesture.dy > 10 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
      onPanResponderRelease: (_, gesture) => {
        if (gesture.dy > 24 || gesture.vy > 0.4) collapseRef.current();
      },
    }),
  ).current;

  return (
    <View style={styles.root}>
      <TitleBar
        title={title}
        subtitle={`Terminal · ${machineName}`}
        onBack={onBack}
        actions={
          <IconButton icon="D" label="Back to chat" onPress={onCollapse} />
        }
      />
      <View style={styles.pane}>
        <View style={styles.grabZone} {...panResponder.panHandlers}>
          <Pressable
            style={styles.grab}
            onPress={onCollapse}
            accessibilityRole="button"
            accessibilityLabel="Back to chat"
          >
            <View style={styles.handle} />
          </Pressable>
        </View>
        <TerminalView
          ref={viewRef}
          environment={environment}
          terminal={terminal}
          mode="control"
          online={online}
          placeholderText={placeholderText}
          initialCols={initialCols}
          initialRows={initialRows}
          style={styles.view}
        />
      </View>
      <TerminalKeyBar
        disabled={!online}
        onInput={(data) => viewRef.current?.input(data)}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  root: {
    flex: 1,
    minHeight: 0,
  },
  pane: {
    flex: 1,
    minHeight: 0,
    borderTopWidth: 1,
    borderColor: colors.panelBorder,
    backgroundColor: colors.terminal,
    overflow: "hidden",
  },
  grabZone: {
    height: 28,
    alignItems: "center",
    justifyContent: "center",
  },
  grab: {
    width: 56,
    height: 28,
    alignItems: "center",
    justifyContent: "center",
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: radii.handle,
    backgroundColor: colors.sheetHandle,
  },
  view: {
    flex: 1,
  },
});

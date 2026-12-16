import { useCallback, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";

import { KeyRow, colors, type KeyRowKey } from "../ui";
import { encodeControlKey, type ControlKeyId } from "./keyInput";

export interface TerminalKeyBarProps {
  disabled?: boolean;
  onInput: (data: string) => void;
}

const BASE_KEYS: readonly KeyRowKey[] = [
  { id: "esc", label: "esc", accessibilityLabel: "Escape" },
  { id: "tab", label: "tab", accessibilityLabel: "Tab" },
  { id: "ctrl", label: "ctrl", accessibilityLabel: "Control" },
  { id: "up", icon: "U", accessibilityLabel: "Up" },
  { id: "down", icon: "D", accessibilityLabel: "Down" },
  { id: "enter", label: "enter", wide: true, accessibilityLabel: "Enter" },
];

export function TerminalKeyBar({ disabled = false, onInput }: TerminalKeyBarProps) {
  const [ctrl, setCtrl] = useState(false);

  const keys = useMemo(
    () =>
      BASE_KEYS.map((key) =>
        key.id === "ctrl" && ctrl
          ? { ...key, label: "ctrl on", accessibilityLabel: "Control on" }
          : key,
      ),
    [ctrl],
  );

  const onKey = useCallback(
    (id: string) => {
      if (disabled) return;
      if (id === "ctrl") {
        setCtrl((value) => !value);
        return;
      }
      onInput(encodeControlKey(id as ControlKeyId, ctrl));
      if (ctrl) setCtrl(false);
    },
    [ctrl, disabled, onInput],
  );

  return (
    <View style={[styles.bar, disabled ? styles.disabled : null]} pointerEvents={disabled ? "none" : "auto"}>
      <KeyRow keys={keys} onKey={onKey} />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    paddingTop: 4,
    paddingBottom: 8,
    backgroundColor: colors.tabBackground,
  },
  disabled: {
    opacity: 0.5,
  },
});

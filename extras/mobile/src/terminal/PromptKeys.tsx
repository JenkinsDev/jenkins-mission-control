import { memo, useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Button, KeyRow, colors, spacing, typography } from "../ui";
import { promptKeyRows } from "./keyInput";

export interface PromptKeysProps {
  optionCount: number;
  disabled?: boolean;
  busy?: boolean;
  error?: string | null;
  onKey: (name: string) => void;
}

export const PromptKeys = memo(function PromptKeys({
  optionCount,
  disabled = false,
  busy = false,
  error,
  onKey,
}: PromptKeysProps) {
  const rows = useMemo(() => promptKeyRows(optionCount), [optionCount]);
  const inactive = disabled || busy;

  return (
    <View>
      {error ? (
        <Text style={styles.error} accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
      <View pointerEvents={inactive ? "none" : "auto"} style={inactive ? styles.disabled : null}>
        {rows.map((row, index) => (
          <KeyRow
            key={index}
            keys={row.map((key) => ({
              id: key.name,
              label: key.label,
              icon: key.icon,
              accessibilityLabel: key.accessibilityLabel,
            }))}
            onKey={onKey}
          />
        ))}
      </View>
      <Button
        label="Enter"
        variant="primary"
        disabled={inactive}
        onPress={() => onKey("enter")}
        style={styles.enter}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  error: {
    ...typography.small,
    color: colors.blocked,
    paddingHorizontal: spacing.x16,
    paddingBottom: spacing.x4,
  },
  disabled: {
    opacity: 0.5,
  },
  enter: {
    height: 50,
    marginHorizontal: spacing.screenEdge,
    marginTop: 2,
    marginBottom: 10,
  },
});

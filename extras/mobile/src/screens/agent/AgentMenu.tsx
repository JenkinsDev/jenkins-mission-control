import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Button, Field, Icon, Sheet, colors, radii, spacing, typography, type IconName } from "../../ui";
import type { StopResult } from "./text";

export interface AgentMenuProps {
  name: string;
  tabName: string;
  canRename: boolean;
  canStop: boolean;
  canClose: boolean;
  onClose: () => void;
  onRename: (name: string) => Promise<string | null>;
  onStop: () => Promise<StopResult>;
  onCloseAgent: () => void;
}

interface MenuRowProps {
  label: string;
  icon?: IconName;
  disabled?: boolean;
  danger?: boolean;
  onPress: () => void;
}

function MenuRow({ label, icon, disabled = false, danger = false, onPress }: MenuRowProps) {
  return (
    <Pressable
      style={({ pressed }) => [
        styles.row,
        disabled ? styles.disabled : pressed ? styles.pressed : null,
      ]}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
    >
      {icon ? (
        <Icon name={icon} size={20} color={danger ? colors.blocked : colors.muted} />
      ) : null}
      <Text style={[styles.rowLabel, danger ? styles.dangerLabel : null]}>{label}</Text>
    </Pressable>
  );
}

export function AgentMenu({
  name,
  tabName,
  canRename,
  canStop,
  canClose,
  onClose,
  onRename,
  onStop,
  onCloseAgent,
}: AgentMenuProps) {
  const [mode, setMode] = useState<"menu" | "rename">("menu");
  const [renameValue, setRenameValue] = useState(tabName);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const runStop = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    const result = await onStop();
    setBusy(false);
    if (result.ok) onClose();
    else setError(result.error);
  };

  const runRename = async () => {
    if (busy) return;
    const next = renameValue.trim();
    if (!next) {
      setError("Enter a tab name.");
      return;
    }
    setBusy(true);
    setError(null);
    const failure = await onRename(next);
    setBusy(false);
    if (failure) setError(failure);
    else onClose();
  };

  return (
    <Sheet onClose={onClose}>
      {mode === "menu" ? (
        <View>
          <Text style={styles.title} numberOfLines={1}>
            {name}
          </Text>
          <MenuRow
            label="Rename tab"
            icon="edit"
            disabled={!canRename || busy}
            onPress={() => {
              setMode("rename");
              setError(null);
            }}
          />
          <MenuRow
            label="Stop this turn"
            icon="stop"
            disabled={!canStop || busy}
            onPress={runStop}
          />
          <MenuRow
            label="Close"
            danger
            disabled={!canClose || busy}
            onPress={onCloseAgent}
          />
          {error ? (
            <Text style={styles.error} accessibilityRole="alert">
              {error}
            </Text>
          ) : null}
        </View>
      ) : (
        <View>
          <Text style={styles.title}>Rename tab</Text>
          <Field
            label="Tab name"
            value={renameValue}
            onChangeText={(value) => {
              setRenameValue(value);
              if (error) setError(null);
            }}
            placeholder="Tab name"
            editable={!busy}
          />
          {error ? (
            <Text style={styles.error} accessibilityRole="alert">
              {error}
            </Text>
          ) : null}
          <View style={styles.actions}>
            <Button
              label="Cancel"
              variant="plain"
              onPress={onClose}
              disabled={busy}
              style={styles.action}
            />
            <Button
              label="Rename"
              variant="primary"
              onPress={runRename}
              disabled={busy}
              style={styles.action}
            />
          </View>
        </View>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  title: {
    ...typography.sheetTitle,
    marginTop: spacing.x4,
    marginBottom: spacing.x8,
  },
  row: {
    minHeight: 52,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.x12,
    paddingHorizontal: spacing.x12,
    borderRadius: radii.row,
    marginBottom: spacing.x8,
    backgroundColor: colors.raised,
    borderWidth: 1,
    borderColor: colors.line,
  },
  rowLabel: {
    ...typography.medium,
    color: colors.text,
  },
  dangerLabel: {
    color: colors.blocked,
  },
  disabled: {
    opacity: 0.4,
  },
  pressed: {
    opacity: 0.7,
  },
  error: {
    ...typography.small,
    color: colors.blocked,
    marginTop: spacing.x8,
  },
  actions: {
    flexDirection: "row",
    gap: spacing.x8,
    marginTop: spacing.x16,
  },
  action: {
    flex: 1,
  },
});

import { memo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { MessageBox } from "../../MessageBox";
import { Icon, IconButton, colors, spacing, typography } from "../../ui";

export interface ComposerProps {
  value: string;
  onChangeText: (value: string) => void;
  onSend: () => void;
  onStop: () => void;
  canAct: boolean;
  working: boolean;
  stopPending: boolean;
  error: string | null;
  note: string | null;
  placeholder: string;
}

const noop = () => {};

export const Composer = memo(function Composer({
  value,
  onChangeText,
  onSend,
  onStop,
  canAct,
  working,
  stopPending,
  error,
  note,
  placeholder,
}: ComposerProps) {
  const canSend = canAct && value.trim().length > 0;

  return (
    <View style={styles.wrap}>
      {error ? (
        <Text style={styles.error} accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
      {note ? <Text style={styles.note}>{note}</Text> : null}
      <View style={styles.box}>
        <View style={styles.input}>
          <MessageBox
            value={value}
            onChangeText={onChangeText}
            onSubmit={onSend}
            onLog={noop}
            placeholder={placeholder}
          />
        </View>
        {working ? (
          <IconButton
            icon="stop"
            label="Stop this turn"
            onPress={onStop}
            disabled={!canAct || stopPending}
          />
        ) : null}
        <Pressable
          style={({ pressed }) => [
            styles.send,
            !canSend ? styles.sendDisabled : null,
            pressed && canSend ? styles.pressed : null,
          ]}
          onPress={onSend}
          disabled={!canSend}
          accessibilityRole="button"
          accessibilityLabel="Send message"
          accessibilityState={{ disabled: !canSend }}
        >
          <Icon name="up" color={colors.onAccent} />
        </Pressable>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: {
    paddingHorizontal: spacing.screenEdge,
    paddingTop: 8,
    paddingBottom: 10,
  },
  error: {
    ...typography.small,
    color: colors.blocked,
    marginBottom: spacing.x4,
    paddingHorizontal: spacing.x4,
  },
  note: {
    ...typography.small,
    color: colors.muted,
    marginBottom: spacing.x4,
    paddingHorizontal: spacing.x4,
  },
  box: {
    backgroundColor: "#1a1e3a",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
    borderRadius: 14,
    padding: 3,
    flexDirection: "row",
    alignItems: "flex-end",
    gap: spacing.x4,
  },
  input: {
    flex: 1,
    minWidth: 0,
    paddingLeft: 10,
  },
  send: {
    width: 44,
    height: 44,
    borderRadius: 10,
    backgroundColor: colors.accentFill,
    alignItems: "center",
    justifyContent: "center",
    margin: 2,
  },
  sendDisabled: {
    opacity: 0.4,
  },
  pressed: {
    opacity: 0.7,
  },
});

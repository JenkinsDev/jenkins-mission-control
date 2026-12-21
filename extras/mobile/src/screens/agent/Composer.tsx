import { memo, useCallback } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { MessageBox } from "../../MessageBox";
import { Icon, fontFamilies, minTouch, rd, spacing } from "../../ui";
import { MicButton } from "./MicButton";
import { useVoiceInput } from "./useVoiceInput";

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
const ROUND_SIZE = 38;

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
  const voice = useVoiceInput(value, onChangeText);
  const { cancel: cancelVoice } = voice;
  const sendNow = useCallback(() => {
    // Stop listening first so a late result can't refill the box after the message goes.
    cancelVoice();
    onSend();
  }, [cancelVoice, onSend]);

  return (
    <View style={styles.wrap}>
      {error ? (
        <Text style={styles.error} accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
      {voice.error ? (
        <Text style={styles.error} accessibilityRole="alert">
          {voice.error}
        </Text>
      ) : null}
      {note ? <Text style={styles.note}>{note}</Text> : null}
      <View style={styles.box}>
        <View style={styles.input}>
          <MessageBox
            value={value}
            onChangeText={voice.onUserChange}
            onSubmit={sendNow}
            onLog={noop}
            placeholder={placeholder}
          />
        </View>
        {working ? (
          <Pressable
            style={({ pressed }) => [
              styles.round,
              styles.stop,
              !canAct || stopPending ? styles.sendDisabled : null,
              pressed ? styles.pressed : null,
            ]}
            onPress={onStop}
            disabled={!canAct || stopPending}
            accessibilityRole="button"
            accessibilityLabel="Stop this turn"
          >
            <Icon name="stop" size={16} color={rd.needs} />
          </Pressable>
        ) : null}
        <MicButton listening={voice.listening} onPress={voice.toggle} />
        <Pressable
          style={({ pressed }) => [
            styles.round,
            styles.send,
            !canSend ? styles.sendDisabled : null,
            pressed && canSend ? styles.pressed : null,
          ]}
          onPress={sendNow}
          disabled={!canSend}
          accessibilityRole="button"
          accessibilityLabel="Send message"
          accessibilityState={{ disabled: !canSend }}
        >
          <Icon name="up" size={18} color="#11121c" />
        </Pressable>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: {
    paddingHorizontal: spacing.screenEdge,
    paddingTop: spacing.x8,
    paddingBottom: spacing.x12,
  },
  error: {
    marginBottom: spacing.x4,
    paddingHorizontal: spacing.x8,
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    lineHeight: 17,
    color: rd.needs,
  },
  note: {
    marginBottom: spacing.x4,
    paddingHorizontal: spacing.x8,
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    lineHeight: 17,
    color: rd.dim,
  },
  // Round 30's message box: a rounded pill with round buttons inside its right end.
  box: {
    backgroundColor: "rgba(28,29,44,0.92)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
    borderRadius: 24,
    paddingVertical: spacing.x4,
    paddingRight: spacing.x4,
    paddingLeft: spacing.x8,
    flexDirection: "row",
    alignItems: "flex-end",
    gap: spacing.x8,
  },
  input: {
    flex: 1,
    minWidth: 0,
  },
  round: {
    width: ROUND_SIZE,
    height: ROUND_SIZE,
    borderRadius: ROUND_SIZE / 2,
    alignItems: "center",
    justifyContent: "center",
    // Centres the round button on the 44 dp text line (minTouch) in a single-line box.
    marginBottom: (minTouch - ROUND_SIZE) / 2,
  },
  stop: {
    backgroundColor: "rgba(240,132,154,0.16)",
  },
  send: {
    backgroundColor: "#e9e7f3",
  },
  sendDisabled: {
    opacity: 0.35,
  },
  pressed: {
    opacity: 0.7,
  },
});

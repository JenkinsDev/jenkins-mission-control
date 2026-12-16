import { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { useCore } from "../../app/hooks";
import { colors, typography } from "../../ui";
import { errorMessage } from "./text";

export interface ShowAllProps {
  chatKey: string;
  itemId: string;
  tone?: "default" | "bubble";
}

export function ShowAll({ chatKey, itemId, tone = "default" }: ShowAllProps) {
  const core = useCore();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    if (busy) return;
    setBusy(true);
    setError(null);
    core.chats
      .loadItem(chatKey, itemId)
      .catch((err: unknown) => setError(errorMessage(err)))
      .finally(() => setBusy(false));
  }, [busy, chatKey, core, itemId]);

  return (
    <View style={styles.wrap}>
      {error ? (
        <Text style={styles.error} numberOfLines={2}>
          Couldn't load the full text: {error}
        </Text>
      ) : null}
      <Pressable
        style={styles.press}
        onPress={load}
        disabled={busy}
        accessibilityRole="button"
        accessibilityLabel={error ? "Try show all again" : "Show all"}
        accessibilityState={{ disabled: busy }}
      >
        <Text
          style={[
            styles.label,
            tone === "bubble" ? styles.bubbleLabel : null,
            busy ? styles.busy : null,
          ]}
        >
          {busy ? "Loading…" : error ? "Try again" : "Show all"}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginTop: 2,
    alignItems: "flex-start",
  },
  press: {
    minHeight: 44,
    justifyContent: "center",
  },
  label: {
    ...typography.smallMedium,
    color: colors.accent,
  },
  bubbleLabel: {
    color: colors.text,
    textDecorationLine: "underline",
  },
  busy: {
    opacity: 0.6,
  },
  error: {
    ...typography.small,
    color: colors.blocked,
  },
});

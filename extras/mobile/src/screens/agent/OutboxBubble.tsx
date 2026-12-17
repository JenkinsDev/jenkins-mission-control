import { memo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import type { OutboxItem } from "../../core/outbox.ts";
import { fontFamilies, rd } from "../../ui";

export interface OutboxBubbleProps {
  item: OutboxItem;
  canRetry: boolean;
  onRetry: (clientId: string) => void;
  onRemove: (clientId: string) => void;
}

function statusText(item: OutboxItem): string {
  if (item.state === "sending") return "Sending…";
  if (item.state === "failed") {
    return item.error ? `Not sent: ${item.error}` : "Not sent";
  }
  return item.error ? `Waiting to send: ${item.error}` : "Waiting to send";
}

export const OutboxBubble = memo(function OutboxBubble({
  item,
  canRetry,
  onRetry,
  onRemove,
}: OutboxBubbleProps) {
  const showActions = item.state !== "sending";
  return (
    <View style={styles.wrap}>
      <View style={[styles.bubble, item.state === "failed" ? styles.bubbleFailed : null]}>
        <Text style={styles.text}>{item.text}</Text>
      </View>
      <Text style={[styles.status, item.state === "failed" ? styles.failed : null]}>
        {statusText(item)}
      </Text>
      {showActions ? (
        <View style={styles.actions}>
          <Pressable
            style={[styles.action, !canRetry ? styles.disabled : null]}
            disabled={!canRetry}
            onPress={() => onRetry(item.clientId)}
            accessibilityRole="button"
            hitSlop={6}
          >
            <Text style={styles.actionText}>Retry</Text>
          </Pressable>
          <Pressable
            style={styles.action}
            onPress={() => onRemove(item.clientId)}
            accessibilityRole="button"
            hitSlop={6}
          >
            <Text style={styles.actionText}>Remove</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
});

// Your message before the agent has it: the same bubble as a sent one, a little faded, with
// its state under it.
const styles = StyleSheet.create({
  wrap: {
    alignItems: "flex-end",
    marginTop: 10,
    marginBottom: 10,
  },
  bubble: {
    maxWidth: "82%",
    backgroundColor: "rgba(134,170,240,0.11)",
    borderWidth: 1,
    borderColor: "rgba(134,170,240,0.16)",
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  bubbleFailed: {
    borderColor: "rgba(240,132,154,0.35)",
  },
  text: {
    fontFamily: fontFamilies.regular,
    fontSize: 15,
    lineHeight: 21,
    color: rd.muted,
  },
  status: {
    marginTop: 5,
    marginRight: 4,
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    lineHeight: 16,
    color: rd.faint,
  },
  failed: {
    color: rd.needs,
  },
  actions: {
    flexDirection: "row",
    gap: 8,
    marginTop: 6,
  },
  action: {
    height: 34,
    paddingHorizontal: 14,
    borderRadius: 9,
    backgroundColor: "rgba(255,255,255,0.07)",
    alignItems: "center",
    justifyContent: "center",
  },
  actionText: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 13.5,
    lineHeight: 17,
    color: rd.text,
  },
  disabled: {
    opacity: 0.45,
  },
});

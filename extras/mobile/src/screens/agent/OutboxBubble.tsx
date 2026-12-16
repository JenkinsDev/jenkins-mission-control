import { memo } from "react";
import { StyleSheet, Text, View } from "react-native";

import type { OutboxItem } from "../../core/outbox.ts";
import { Button, colors, radii, spacing, typography } from "../../ui";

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
    <View style={styles.bubble}>
      <Text style={styles.text}>{item.text}</Text>
      <Text style={[styles.status, item.state === "failed" ? styles.failed : null]}>
        {statusText(item)}
      </Text>
      {showActions ? (
        <View style={styles.actions}>
          <Button
            label="Retry"
            variant="plain"
            disabled={!canRetry}
            onPress={() => onRetry(item.clientId)}
            style={styles.action}
          />
          <Button
            label="Remove"
            variant="plain"
            onPress={() => onRemove(item.clientId)}
            style={styles.action}
          />
        </View>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  bubble: {
    alignSelf: "flex-end",
    maxWidth: 286,
    backgroundColor: "#3a3468",
    borderRadius: 12,
    borderBottomRightRadius: 4,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: spacing.x16,
  },
  text: {
    ...typography.body,
    color: colors.text,
  },
  status: {
    ...typography.small,
    color: colors.muted,
    marginTop: 6,
  },
  failed: {
    color: colors.blocked,
  },
  actions: {
    flexDirection: "row",
    gap: spacing.x8,
    marginTop: spacing.x8,
  },
  action: {
    paddingHorizontal: 12,
  },
});

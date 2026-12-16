import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import type { ChatItem } from "../../core/protocol.ts";
import { Icon, colors, radii, spacing, typography } from "../../ui";
import { MarkdownText } from "./MarkdownText";
import { QuestionCard } from "./QuestionCard";
import { ShowAll } from "./ShowAll";

export function UserItem({ item, chatKey }: { item: ChatItem; chatKey: string }) {
  return (
    <View style={styles.userBubble}>
      <Text style={styles.userText}>{item.text ?? ""}</Text>
      {item.clipped ? <ShowAll chatKey={chatKey} itemId={item.id} tone="bubble" /> : null}
    </View>
  );
}

export function AssistantItem({ item, chatKey }: { item: ChatItem; chatKey: string }) {
  return (
    <View style={styles.assistant}>
      <MarkdownText text={item.text ?? ""} />
      {item.clipped ? <ShowAll chatKey={chatKey} itemId={item.id} /> : null}
    </View>
  );
}

/** Claude saves the short notes it writes between steps as thinking too. */
const SHORT_NOTE = 600;

export function ThinkingItem({ item, chatKey }: { item: ChatItem; chatKey: string }) {
  const [open, setOpen] = useState(false);
  const text = item.text ?? "";
  if (!item.clipped && text.length <= SHORT_NOTE) {
    return (
      <View style={styles.assistant}>
        <MarkdownText text={text} />
      </View>
    );
  }
  return (
    <View style={styles.thinking}>
      <Pressable
        style={styles.thinkingHead}
        onPress={() => setOpen((value) => !value)}
        accessibilityRole="button"
        accessibilityLabel={open ? "Hide thinking" : "Show thinking"}
        accessibilityState={{ expanded: open }}
      >
        <Icon
          name="ch"
          size={16}
          color={colors.dim}
          style={{ transform: [{ rotate: open ? "90deg" : "0deg" }] }}
        />
        <Text style={styles.thinkingTitle}>Thinking</Text>
      </Pressable>
      {open ? (
        <View style={styles.thinkingBody}>
          <Text style={styles.thinkingText}>{item.text ?? ""}</Text>
          {item.clipped ? <ShowAll chatKey={chatKey} itemId={item.id} /> : null}
        </View>
      ) : null}
    </View>
  );
}

export function NoticeItem({ item, chatKey }: { item: ChatItem; chatKey: string }) {
  return (
    <View style={styles.notice}>
      <Text style={styles.noticeText}>{item.text ?? ""}</Text>
      {item.clipped ? <ShowAll chatKey={chatKey} itemId={item.id} /> : null}
    </View>
  );
}

export function AgentItem({ item, chatKey }: { item: ChatItem; chatKey: string }) {
  const sender = item.from ? `From ${item.from}` : "From another agent";
  return (
    <View style={styles.agentCard}>
      <Text style={styles.agentFrom}>{sender}</Text>
      <MarkdownText text={item.text ?? ""} />
      {item.clipped ? <ShowAll chatKey={chatKey} itemId={item.id} /> : null}
    </View>
  );
}

export function QuestionItem({ item }: { item: ChatItem }) {
  if (!item.question) return null;
  return <QuestionCard question={item.question} />;
}

const styles = StyleSheet.create({
  userBubble: {
    alignSelf: "flex-end",
    maxWidth: "86%",
    backgroundColor: "#3a3468",
    borderRadius: 12,
    borderBottomRightRadius: 4,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginTop: spacing.x8,
    marginBottom: spacing.x20,
  },
  userText: {
    ...typography.body,
    color: colors.text,
  },
  assistant: {
    marginBottom: spacing.x16,
  },
  thinking: {
    backgroundColor: colors.slotBackground,
    borderRadius: radii.chip,
    marginBottom: spacing.x16,
    overflow: "hidden",
  },
  thinkingHead: {
    minHeight: 44,
    paddingHorizontal: spacing.x12,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.x8,
  },
  thinkingTitle: {
    ...typography.smallMedium,
    color: colors.muted,
  },
  thinkingBody: {
    paddingHorizontal: spacing.x12,
    paddingBottom: spacing.x12,
  },
  thinkingText: {
    ...typography.small,
    fontStyle: "italic",
    color: colors.muted,
  },
  notice: {
    alignItems: "center",
    marginBottom: spacing.x16,
    paddingHorizontal: spacing.x8,
  },
  noticeText: {
    ...typography.small,
    color: colors.dim,
    textAlign: "center",
  },
  agentCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radii.chip,
    padding: spacing.x12,
    marginBottom: spacing.x16,
  },
  agentFrom: {
    ...typography.smallMedium,
    color: colors.accent,
    marginBottom: spacing.x4,
  },
});

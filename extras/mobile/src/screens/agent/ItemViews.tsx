import { useRef, useState } from "react";
import {
  Animated,
  Easing,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";

import type { ChatItem } from "../../core/protocol.ts";
import { splitTerminalKey } from "../../core/index.ts";
import {
  Icon,
  ProgramIcon,
  colors,
  fontFamilies,
  radii,
  spacing,
  typography,
} from "../../ui";
import { MarkdownText } from "./MarkdownText";
import { QuestionCard } from "./QuestionCard";
import { ShowAll } from "./ShowAll";
import { useLinks } from "./useLinks";
import { useTerminalLabel } from "./useTerminalLabel";

function LinkedMarkdown({
  text,
  chatKey,
  compact = false,
}: {
  text: string;
  chatKey: string;
  compact?: boolean;
}) {
  const { onLink, message } = useLinks(chatKey);
  return (
    <>
      <MarkdownText text={text} onLink={onLink} compact={compact} />
      {message ? <Text style={styles.linkError}>{message}</Text> : null}
    </>
  );
}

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
      <LinkedMarkdown text={item.text ?? ""} chatKey={chatKey} />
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
        <LinkedMarkdown text={text} chatKey={chatKey} />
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

function DashedLine() {
  const [width, setWidth] = useState(0);
  const count = Math.max(1, Math.ceil(width / 7));
  return (
    <View
      style={styles.dashLine}
      onLayout={(event) => {
        const next = Math.round(event.nativeEvent.layout.width);
        if (next !== width) setWidth(next);
      }}
    >
      {width > 0
        ? Array.from({ length: count }, (_, index) => (
            <View
              key={index}
              style={[
                styles.dash,
                index === count - 1 ? null : styles.dashGap,
              ]}
            />
          ))
        : null}
    </View>
  );
}

export function AgentItem({ item, chatKey }: { item: ChatItem; chatKey: string }) {
  const [open, setOpen] = useState(false);
  const rotation = useRef(new Animated.Value(0)).current;
  const parts = splitTerminalKey(chatKey);
  const environment = parts?.environment ?? "";
  const receiverAddress = parts?.terminal ?? "";
  const fromAddress = (item.from ?? "").trim();
  const sender = useTerminalLabel(environment, fromAddress);
  const receiver = useTerminalLabel(environment, receiverAddress);
  const senderName = fromAddress ? sender.label : "Another agent";
  const receiverName = receiver.label || receiverAddress || "this agent";

  const toggle = () => {
    const next = !open;
    setOpen(next);
    Animated.timing(rotation, {
      toValue: next ? 1 : 0,
      duration: 180,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  };

  const rotate = rotation.interpolate({
    inputRange: [0, 1],
    outputRange: ["0deg", "90deg"],
  });

  return (
    <View style={styles.agentWrap}>
      <Pressable
        style={({ pressed }) => [styles.agentRow, pressed ? styles.pressed : null]}
        onPress={toggle}
        accessibilityRole="button"
        accessibilityLabel={`Message from ${senderName} to ${receiverName}`}
        accessibilityState={{ expanded: open }}
      >
        <DashedLine />
        <View style={styles.agentPill}>
          <ProgramIcon program={sender.program ?? ""} size={18} />
          <Text style={styles.agentSender} numberOfLines={1}>{senderName}</Text>
          <Icon
            name="up"
            size={12}
            color={colors.dim}
            style={{ transform: [{ rotate: "90deg" }] }}
          />
          <ProgramIcon program={receiver.program ?? ""} size={18} />
          <Text style={styles.agentReceiver} numberOfLines={1}>{receiverName}</Text>
          <Animated.View style={{ transform: [{ rotate }] }}>
            <Icon name="ch" size={14} color={colors.dim} />
          </Animated.View>
        </View>
        <DashedLine />
      </Pressable>
      {open ? (
        <View style={styles.agentCard}>
          <LinkedMarkdown text={item.text ?? ""} chatKey={chatKey} compact />
          {item.clipped ? <ShowAll chatKey={chatKey} itemId={item.id} /> : null}
        </View>
      ) : null}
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
    marginBottom: 18,
  },
  userText: {
    ...typography.body,
    color: colors.text,
  },
  assistant: {
    marginBottom: 14,
  },
  thinking: {
    backgroundColor: colors.slotBackground,
    borderRadius: radii.chip,
    marginBottom: 14,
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
    marginBottom: 14,
    paddingHorizontal: spacing.x8,
  },
  noticeText: {
    ...typography.small,
    color: colors.dim,
    textAlign: "center",
  },
  agentWrap: {
    marginBottom: 14,
  },
  agentRow: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  dashLine: {
    flex: 1,
    height: 1,
    flexDirection: "row",
    alignItems: "center",
    overflow: "hidden",
  },
  dash: {
    width: 4,
    height: 1,
    backgroundColor: colors.asideLine,
  },
  dashGap: {
    marginRight: 3,
  },
  agentPill: {
    flexShrink: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    backgroundColor: colors.asidePill,
    borderRadius: 999,
    paddingTop: 5,
    paddingBottom: 5,
    paddingLeft: 6,
    paddingRight: 11,
  },
  agentSender: {
    ...typography.small,
    fontFamily: fontFamilies.semiBold,
    color: colors.text,
    flexShrink: 1,
  },
  agentReceiver: {
    ...typography.small,
    color: colors.asideText,
    flexShrink: 1,
  },
  agentCard: {
    backgroundColor: colors.asideFill,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: colors.asideBorder,
    borderRadius: radii.chip,
    padding: spacing.x12,
    marginTop: 10,
  },
  pressed: {
    opacity: 0.7,
  },
  linkError: {
    ...typography.small,
    color: colors.blocked,
    marginTop: spacing.x4,
  },
});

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
import { Icon, ProgramIcon, fontFamilies, rd } from "../../ui";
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
          color={rd.faint}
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
            color={rd.dim}
            style={{ transform: [{ rotate: "90deg" }] }}
          />
          <ProgramIcon program={receiver.program ?? ""} size={18} />
          <Text style={styles.agentReceiver} numberOfLines={1}>{receiverName}</Text>
          <Animated.View style={{ transform: [{ rotate }] }}>
            <Icon name="ch" size={14} color={rd.dim} />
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
  // Your messages are the only bubbles; the agent's side sits in its turn cards.
  userBubble: {
    alignSelf: "flex-end",
    maxWidth: "82%",
    backgroundColor: "rgba(134,170,240,0.16)",
    borderWidth: 1,
    borderColor: "rgba(134,170,240,0.22)",
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginTop: 10,
    marginBottom: 10,
  },
  userText: {
    fontFamily: fontFamilies.regular,
    fontSize: 15,
    lineHeight: 21,
    color: rd.text,
  },
  assistant: {},
  thinking: {
    marginHorizontal: -4,
  },
  thinkingHead: {
    minHeight: 32,
    paddingHorizontal: 4,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  thinkingTitle: {
    fontFamily: fontFamilies.medium,
    fontSize: 13,
    lineHeight: 17,
    color: rd.faint,
  },
  thinkingBody: {
    paddingHorizontal: 4,
    paddingBottom: 4,
  },
  thinkingText: {
    fontFamily: fontFamilies.regular,
    fontSize: 13.5,
    lineHeight: 20,
    fontStyle: "italic",
    color: rd.dim,
  },
  notice: {
    alignItems: "center",
    marginVertical: 10,
    paddingHorizontal: 8,
  },
  noticeText: {
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    lineHeight: 17,
    color: rd.faint,
    textAlign: "center",
  },
  agentWrap: {
    marginVertical: 10,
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
    backgroundColor: "rgba(255,255,255,0.14)",
  },
  dashGap: {
    marginRight: 3,
  },
  agentPill: {
    flexShrink: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    backgroundColor: "rgba(255,255,255,0.06)",
    borderRadius: 999,
    paddingVertical: 5,
    paddingLeft: 6,
    paddingRight: 11,
  },
  agentSender: {
    flexShrink: 1,
    fontFamily: fontFamilies.semiBold,
    fontSize: 12.5,
    lineHeight: 17,
    color: rd.text,
  },
  agentReceiver: {
    flexShrink: 1,
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    lineHeight: 17,
    color: rd.dim,
  },
  agentCard: {
    backgroundColor: rd.card,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: "rgba(255,255,255,0.14)",
    borderRadius: 14,
    padding: 12,
    marginTop: 10,
  },
  pressed: {
    opacity: 0.7,
  },
  linkError: {
    marginTop: 4,
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    lineHeight: 17,
    color: rd.needs,
  },
});

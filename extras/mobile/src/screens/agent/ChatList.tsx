import { memo, useCallback, useRef, useState, type ComponentType, type ReactElement, type RefObject } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { FlashList, type FlashListProps, type FlashListRef } from "@shopify/flash-list";
import Animated, {
  useAnimatedScrollHandler,
  useSharedValue,
  type SharedValue,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

import type { ChatItem } from "../../core/protocol.ts";
import { Empty, Icon, ProgramIcon, Skeleton, colors, fontFamilies, rd, spacing, typography } from "../../ui";
import { programKey } from "../callouts/model.ts";
import { clockTime } from "../kanban/format.ts";
import type { ChatEntry } from "./entries";
import {
  AgentItem,
  AssistantItem,
  NoticeItem,
  QuestionItem,
  ThinkingItem,
  UserItem,
} from "./ItemViews";
import { OutboxBubble } from "./OutboxBubble";
import { programLabel } from "./text";
import { ToolCard, ToolGroup } from "./ToolRows";

function ItemView({ chatKey, item, end }: { chatKey: string; item: ChatItem; end: boolean }) {
  switch (item.kind) {
    case "user":
      return <UserItem item={item} chatKey={chatKey} />;
    case "assistant":
      return <AssistantItem item={item} chatKey={chatKey} />;
    case "thinking":
      return <ThinkingItem item={item} chatKey={chatKey} />;
    case "tool":
      return item.tool ? <ToolCard chatKey={chatKey} item={item} end={end} /> : null;
    case "question":
      return <QuestionItem item={item} />;
    case "agent":
      return <AgentItem item={item} chatKey={chatKey} />;
    case "notice":
      return <NoticeItem item={item} chatKey={chatKey} />;
    default:
      return null;
  }
}

interface RowProps {
  entry: ChatEntry;
  chatKey: string;
  program: string;
  title: string;
  online: boolean;
  onRetryOutbox: (clientId: string) => void;
  onRemoveOutbox: (clientId: string) => void;
}

/** A turn card's opening row: the program and the time the turn started. */
function TurnHead({ at, program, title }: { at: number; program: string; title: string }) {
  const label = programLabel(program) || title;
  const time = clockTime(at);
  return (
    <View style={[styles.cell, styles.head]}>
      {program ? <ProgramIcon program={programKey(program)} size={18} /> : null}
      <Text style={styles.headText} numberOfLines={1}>
        {time ? `${label} \u00b7 ${time}` : label}
      </Text>
    </View>
  );
}

function sameItems(previous: ChatItem[], next: ChatItem[]): boolean {
  if (previous.length !== next.length) return false;
  for (let i = 0; i < previous.length; i += 1) {
    if (previous[i] !== next[i]) return false;
  }
  return true;
}

/**
 * Entries are rebuilt on every chat update, so a row compares what it draws rather than the
 * entry object: an unchanged message or tool run doesn't render again while another streams.
 */
function sameRow(previous: RowProps, next: RowProps): boolean {
  if (previous.chatKey !== next.chatKey) return false;
  const a = previous.entry;
  const b = next.entry;
  if (a.type !== b.type || a.key !== b.key) return false;
  switch (a.type) {
    case "head":
      return (
        b.type === "head" &&
        a.at === b.at &&
        previous.program === next.program &&
        previous.title === next.title
      );
    case "item":
      return b.type === "item" && a.item === b.item && a.card === b.card && a.end === b.end;
    case "tools":
      return (
        b.type === "tools" &&
        a.summary === b.summary &&
        a.end === b.end &&
        sameItems(a.items, b.items)
      );
    case "outbox":
      return (
        b.type === "outbox" &&
        a.item === b.item &&
        previous.online === next.online &&
        previous.onRetryOutbox === next.onRetryOutbox &&
        previous.onRemoveOutbox === next.onRemoveOutbox
      );
  }
}

const Row = memo(function Row({
  entry,
  chatKey,
  program,
  title,
  online,
  onRetryOutbox,
  onRemoveOutbox,
}: RowProps) {
  if (entry.type === "head") return <TurnHead at={entry.at} program={program} title={title} />;
  if (entry.type === "outbox") {
    return (
      <OutboxBubble
        item={entry.item}
        canRetry={online}
        onRetry={onRetryOutbox}
        onRemove={onRemoveOutbox}
      />
    );
  }
  const body =
    entry.type === "tools" ? (
      <ToolGroup chatKey={chatKey} items={entry.items} summary={entry.summary} end={entry.end} />
    ) : (
      <ItemView chatKey={chatKey} item={entry.item} end={entry.end} />
    );
  if (!entry.card) return body;
  const flush = entry.type === "tools" || entry.item.kind === "tool";
  return (
    <View style={[styles.cell, flush ? styles.flush : null, entry.end ? styles.end : null]}>
      {body}
    </View>
  );
}, sameRow);

export interface ChatListProps {
  entries: ChatEntry[];
  /** Room for the header, which floats over the top of the list. */
  topSpace: number;
  /** 1 while reading back hides the header, 0 to show it. Set on the UI thread. */
  headerHidden: SharedValue<number>;
  chatKey: string;
  /** The agent's program and name, for the turn cards' heads. */
  program: string;
  title: string;
  online: boolean;
  loading: boolean;
  waiting: boolean;
  error: string | null;
  onOpenTerminal: () => void;
  canRetryOpen: boolean;
  onRetryOpen: () => void;
  canPage: boolean;
  olderBusy: boolean;
  olderError: string | null;
  onLoadOlder: () => void;
  onRetryOlder: () => void;
  onRetryOutbox: (clientId: string) => void;
  onRemoveOutbox: (clientId: string) => void;
}

// FlashList recycles rows instead of building each one as it scrolls into view, which long
// agent chats (Codex runs a row per command) need. It's wrapped so Reanimated gets its scroll
// events on the UI thread.
const AnimatedFlashList = Animated.createAnimatedComponent(
  FlashList as ComponentType<FlashListProps<ChatEntry> & { ref?: RefObject<FlashListRef<ChatEntry> | null> }>,
);

/** Rows of the same type recycle into each other, so the list keeps a pool per type. */
function rowType(entry: ChatEntry): string {
  if (entry.type === "item") return `${entry.card ? "card" : "plain"}:${entry.item.kind}`;
  return entry.type;
}

/** How near the bottom counts as reading the newest, in dp. */
const NEWEST_SLACK = 64;

function LoadingChat({ topSpace }: { topSpace: number }) {
  return (
    <View style={[styles.skeleton, { paddingTop: topSpace + spacing.x16 }]}>
      <View style={styles.skeletonRight}>
        <Skeleton width={210} height={42} />
      </View>
      <Skeleton width="85%" height={62} />
      <Skeleton width="70%" height={62} />
      <Skeleton width="92%" height={42} />
    </View>
  );
}

export const ChatList = memo(function ChatList({
  entries,
  topSpace,
  headerHidden,
  chatKey,
  program,
  title,
  online,
  loading,
  waiting,
  error,
  onOpenTerminal,
  canRetryOpen,
  onRetryOpen,
  canPage,
  olderBusy,
  olderError,
  onLoadOlder,
  onRetryOlder,
  onRetryOutbox,
  onRemoveOutbox,
}: ChatListProps) {
  const listRef = useRef<FlashListRef<ChatEntry>>(null);
  // Scrolling is watched on the UI thread, so following new messages and hiding the header
  // don't wait for JavaScript, which is busy while the agent streams.
  const atNewest = useSharedValue(true);
  const lastY = useSharedValue(0);
  const [showJump, setShowJump] = useState(false);

  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      const y = event.contentOffset.y;
      const fromBottom = event.contentSize.height - event.layoutMeasurement.height - y;
      const away = fromBottom > NEWEST_SLACK;
      if (away === atNewest.value) {
        atNewest.value = !away;
        scheduleOnRN(setShowJump, away);
      }
      // Reading back scrolls up: hide the header then, and bring it back on the way down.
      const moved = y - lastY.value;
      if (!away) headerHidden.value = 0;
      else if (Math.abs(moved) > 8) headerHidden.value = moved < 0 ? 1 : 0;
      if (!away || Math.abs(moved) > 8) lastY.value = y;
    },
  });

  // A reply growing as it streams changes the content's height without adding a row. While
  // you're at the newest, stay with it; once you've scrolled up, leave the list alone.
  const onContentSizeChange = useCallback(() => {
    if (atNewest.value) listRef.current?.scrollToEnd({ animated: false });
  }, [atNewest]);

  const jump = useCallback(() => {
    atNewest.value = true;
    setShowJump(false);
    listRef.current?.scrollToEnd({ animated: true });
  }, [atNewest]);

  const renderItem = useCallback(
    ({ item }: { item: ChatEntry }) => (
      <Row
        entry={item}
        chatKey={chatKey}
        program={program}
        title={title}
        online={online}
        onRetryOutbox={onRetryOutbox}
        onRemoveOutbox={onRemoveOutbox}
      />
    ),
    [chatKey, online, onRemoveOutbox, onRetryOutbox, program, title],
  );

  const keyExtractor = useCallback((entry: ChatEntry) => entry.key, []);

  const handleStart = useCallback(() => {
    if (canPage && !olderBusy && !olderError) onLoadOlder();
  }, [canPage, olderBusy, olderError, onLoadOlder]);

  if (loading) return <LoadingChat topSpace={topSpace} />;

  if (error) {
    return (
      <Empty
        style={{ paddingTop: topSpace }}
        title="Couldn't open the chat"
        message={error}
        actionLabel={canRetryOpen ? "Try again" : undefined}
        onAction={canRetryOpen ? onRetryOpen : undefined}
      />
    );
  }

  if (entries.length === 0) {
    if (waiting) {
      return (
        <Empty
          style={{ paddingTop: topSpace }}
          title="No conversation yet"
          message="It shows here once the agent writes its first reply."
          actionLabel="Open the terminal"
          onAction={onOpenTerminal}
        />
      );
    }
    return (
      <Empty
        style={{ paddingTop: topSpace }}
        title="No messages yet"
        message="Type a message below, or open the terminal."
      />
    );
  }

  let footer: ReactElement | undefined;
  if (olderBusy) {
    footer = (
      <View style={styles.footer}>
        <Text style={styles.footerText}>Loading earlier messages…</Text>
      </View>
    );
  } else if (olderError) {
    footer = (
      <View style={styles.footer}>
        <Text style={styles.footerError}>Couldn't load earlier messages: {olderError}</Text>
        <Pressable
          style={styles.retry}
          onPress={onRetryOlder}
          disabled={!online}
          accessibilityRole="button"
          accessibilityLabel="Try loading earlier messages again"
          accessibilityState={{ disabled: !online }}
        >
          <Text style={[styles.retryLabel, !online ? styles.disabledText : null]}>
            Try again
          </Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.listWrap}>
      <AnimatedFlashList
        ref={listRef}
        data={entries}
        keyExtractor={keyExtractor}
        getItemType={rowType}
        renderItem={renderItem}
        onScroll={onScroll}
        scrollEventThrottle={16}
        onContentSizeChange={onContentSizeChange}
        onStartReached={handleStart}
        onStartReachedThreshold={0.4}
        keyboardShouldPersistTaps="handled"
        maintainVisibleContentPosition={{
          startRenderingFromBottom: true,
          autoscrollToBottomThreshold: 0.2,
          animateAutoScrollToBottom: false,
        }}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ ...styles.content, paddingTop: topSpace + 12 }}
        ListHeaderComponent={footer}
      />
      {showJump ? (
        <Pressable
          style={styles.jump}
          onPress={jump}
          accessibilityRole="button"
          accessibilityLabel="Jump to newest"
        >
          <Icon name="D" size={20} color={colors.text} />
        </Pressable>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  listWrap: {
    flex: 1,
    minHeight: 0,
  },
  content: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 12,
  },
  // One row of a turn card. The head rounds its top, the closing row its bottom, and the rows
  // between draw only the sides, so the rows read as one card.
  cell: {
    backgroundColor: rd.card,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: "rgba(255,255,255,0.06)",
    paddingHorizontal: 14,
    paddingBottom: 10,
  },
  head: {
    marginTop: 6,
    borderTopWidth: 1,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    paddingTop: 12,
    paddingBottom: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  headText: {
    flexShrink: 1,
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    lineHeight: 17,
    color: rd.faint,
  },
  // Tool rows run edge to edge inside the card, between hairlines.
  flush: {
    paddingHorizontal: 0,
  },
  end: {
    marginBottom: 10,
    borderBottomWidth: 1,
    borderBottomLeftRadius: 18,
    borderBottomRightRadius: 18,
    paddingBottom: 12,
  },
  skeleton: {
    paddingHorizontal: spacing.screenEdge,
    paddingVertical: 20,
    gap: spacing.x16,
  },
  skeletonRight: {
    alignItems: "flex-end",
  },
  footer: {
    alignItems: "center",
    paddingVertical: spacing.x12,
    gap: spacing.x4,
  },
  footerText: {
    ...typography.small,
    color: colors.dim,
  },
  footerError: {
    ...typography.small,
    color: colors.blocked,
    textAlign: "center",
  },
  retry: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: 12,
  },
  retryLabel: {
    ...typography.smallMedium,
    color: colors.accent,
  },
  disabledText: {
    opacity: 0.4,
  },
  jump: {
    position: "absolute",
    alignSelf: "center",
    bottom: 12,
    width: 44,
    height: 44,
    borderRadius: 10,
    backgroundColor: colors.raised,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: "center",
    justifyContent: "center",
  },
});

import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import {
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";

import type { ChatItem } from "../../core/protocol.ts";
import { Empty, Icon, Skeleton, colors, spacing, typography } from "../../ui";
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
import { ToolCard, ToolGroup } from "./ToolRows";

interface ChatItemRowProps {
  chatKey: string;
  item: ChatItem;
}

const ChatItemRow = memo(
  function ChatItemRow({ chatKey, item }: ChatItemRowProps) {
    switch (item.kind) {
      case "user":
        return <UserItem item={item} chatKey={chatKey} />;
      case "assistant":
        return <AssistantItem item={item} chatKey={chatKey} />;
      case "thinking":
        return <ThinkingItem item={item} chatKey={chatKey} />;
      case "tool":
        return item.tool ? <ToolCard chatKey={chatKey} item={item} /> : null;
      case "question":
        return <QuestionItem item={item} />;
      case "agent":
        return <AgentItem item={item} chatKey={chatKey} />;
      case "notice":
        return <NoticeItem item={item} chatKey={chatKey} />;
      default:
        return null;
    }
  },
  (previous, next) => previous.chatKey === next.chatKey && previous.item === next.item,
);

export interface ChatListProps {
  entries: ChatEntry[];
  /** Room for the header, which floats over the top of the list. */
  topSpace: number;
  onHideHeader: (hide: boolean) => void;
  chatKey: string;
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
  onHideHeader,
  chatKey,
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
  const listRef = useRef<FlatList<ChatEntry>>(null);
  const atNewestRef = useRef(true);
  const lastYRef = useRef(0);
  const draggedRef = useRef(false);
  const [showJump, setShowJump] = useState(false);

  const inverted = useMemo(() => entries.slice().reverse(), [entries]);
  const newestKey = entries.length > 0 ? entries[entries.length - 1].key : "";

  useEffect(() => {
    if (newestKey && atNewestRef.current) {
      listRef.current?.scrollToOffset({ offset: 0, animated: false });
    }
  }, [newestKey]);

  const onScroll = useCallback(
    (event: { nativeEvent: { contentOffset: { y: number } } }) => {
      const y = event.nativeEvent.contentOffset.y;
      const away = y > 64;
      // Tall new content shifts the list by itself. Only a drag stops it following.
      if (atNewestRef.current && !draggedRef.current && y > 0) {
        if (y > lastYRef.current) listRef.current?.scrollToOffset({ offset: 0, animated: false });
        if (away) return;
      }
      if (away === atNewestRef.current) {
        atNewestRef.current = !away;
        setShowJump(away);
      }
      // The list is upside down: a growing offset means reading back.
      const moved = y - lastYRef.current;
      if (!away) onHideHeader(false);
      else if (Math.abs(moved) > 8) onHideHeader(moved > 0);
      if (!away || Math.abs(moved) > 8) lastYRef.current = y;
    },
    [onHideHeader],
  );

  const jump = useCallback(() => {
    atNewestRef.current = true;
    setShowJump(false);
    listRef.current?.scrollToOffset({ offset: 0, animated: true });
  }, []);

  const renderItem = useCallback(
    ({ item }: { item: ChatEntry }) => {
      if (item.type === "item") {
        return <ChatItemRow chatKey={chatKey} item={item.item} />;
      }
      if (item.type === "tools") {
        return <ToolGroup chatKey={chatKey} items={item.items} summary={item.summary} />;
      }
      return (
        <OutboxBubble
          item={item.item}
          canRetry={online}
          onRetry={onRetryOutbox}
          onRemove={onRemoveOutbox}
        />
      );
    },
    [chatKey, online, onRemoveOutbox, onRetryOutbox],
  );

  const keyExtractor = useCallback((entry: ChatEntry) => entry.key, []);

  const handleEnd = useCallback(() => {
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
      <FlatList
        ref={listRef}
        inverted
        data={inverted}
        keyExtractor={keyExtractor}
        renderItem={renderItem}
        onScroll={onScroll}
        onScrollBeginDrag={() => {
          draggedRef.current = true;
        }}
        onMomentumScrollEnd={() => {
          draggedRef.current = false;
        }}
        scrollEventThrottle={32}
        onEndReached={handleEnd}
        onEndReachedThreshold={0.4}
        keyboardShouldPersistTaps="handled"
        maintainVisibleContentPosition={{ minIndexForVisible: 0 }}
        initialNumToRender={12}
        maxToRenderPerBatch={10}
        windowSize={9}
        updateCellsBatchingPeriod={50}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.content, { paddingBottom: topSpace + spacing.x16 }]}
        ListFooterComponent={footer}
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
    paddingHorizontal: spacing.screenEdge,
    paddingTop: spacing.x8,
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

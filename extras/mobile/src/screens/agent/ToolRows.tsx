import { memo, useCallback, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { useCore } from "../../app/hooks";
import type { ChatItem, ToolDetail } from "../../core/protocol.ts";
import { Icon, colors, fontFamilies, radii, spacing, typography } from "../../ui";
import { errorMessage, formatAge } from "./text";

interface ToolRowProps {
  chatKey: string;
  item: ChatItem;
  inset?: boolean;
  divided?: boolean;
}

function DetailBlock({
  label,
  text,
  diff = false,
}: {
  label: string;
  text: string;
  diff?: boolean;
}) {
  const lines = text.split("\n");
  return (
    <View style={styles.detailSection}>
      <Text style={styles.detailLabel}>{label}</Text>
      {diff ? (
        <ScrollView style={styles.detailScroll} nestedScrollEnabled>
          {lines.map((line, index) => (
            <Text
              key={index}
              style={[
                styles.detailText,
                line.startsWith("+") ? styles.diffAdd : null,
                line.startsWith("-") ? styles.diffDel : null,
              ]}
            >
              {line.length > 0 ? line : " "}
            </Text>
          ))}
        </ScrollView>
      ) : (
        <ScrollView style={styles.detailScroll} nestedScrollEnabled>
          <Text style={styles.detailText} selectable>
            {text}
          </Text>
        </ScrollView>
      )}
    </View>
  );
}

export function ToolDetailView({ detail }: { detail: ToolDetail }) {
  const input = detail.input ?? "";
  const output = detail.output ?? "";
  const diff = detail.diff ?? "";
  if (!input && !output && !diff) {
    return <Text style={styles.noDetail}>No detail available.</Text>;
  }
  return (
    <View>
      {input ? <DetailBlock label="Input" text={input} /> : null}
      {output ? <DetailBlock label="Output" text={output} /> : null}
      {diff ? <DetailBlock label="Diff" text={diff} diff /> : null}
    </View>
  );
}

export function ToolRow({ chatKey, item, inset = false, divided = false }: ToolRowProps) {
  const core = useCore();
  const [open, setOpen] = useState(false);
  const [detail, setDetail] = useState<ToolDetail | null>(item.tool?.detail ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    if (busy) return;
    setBusy(true);
    setError(null);
    core.chats
      .loadItem(chatKey, item.id)
      .then((full) => {
        if (full.tool?.detail) setDetail(full.tool.detail);
      })
      .catch((err: unknown) => setError(errorMessage(err)))
      .finally(() => setBusy(false));
  }, [busy, chatKey, core, item.id]);

  const toggle = useCallback(() => {
    if (open) {
      setOpen(false);
      return;
    }
    setOpen(true);
    if (!detail && !item.tool?.detail) load();
  }, [detail, item.tool?.detail, load, open]);

  const tool = item.tool;
  if (!tool) return null;

  return (
    <View style={divided ? styles.divided : null}>
      <Pressable
        style={({ pressed }) => [
          styles.toolRow,
          inset ? styles.toolRowInset : null,
          pressed ? styles.pressed : null,
        ]}
        onPress={toggle}
        accessibilityRole="button"
        accessibilityLabel={`${tool.title}. ${tool.status}. Show tool detail`}
        accessibilityState={{ expanded: open }}
      >
        <Text
          style={[
            styles.toolTitle,
            tool.status === "error" ? styles.toolError : null,
          ]}
          numberOfLines={2}
        >
          {tool.title}
        </Text>
        {tool.added !== undefined ? (
          <Text style={styles.added}>+{tool.added}</Text>
        ) : null}
        {tool.removed !== undefined ? (
          <Text style={styles.removed}>-{tool.removed}</Text>
        ) : null}
      </Pressable>
      {open ? (
        <View style={[styles.detail, inset ? styles.detailInset : null]}>
          {busy ? <Text style={styles.detailMuted}>Loading…</Text> : null}
          {error ? (
            <View>
              <Text style={styles.detailError}>Couldn't load the detail: {error}</Text>
              <Pressable
                style={styles.retry}
                onPress={load}
                accessibilityRole="button"
                accessibilityLabel="Try loading the tool detail again"
              >
                <Text style={styles.retryLabel}>Try again</Text>
              </Pressable>
            </View>
          ) : null}
          {detail ? <ToolDetailView detail={detail} /> : null}
          {!busy && !error && !detail ? (
            <Text style={styles.detailMuted}>No detail available.</Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

export interface ToolCardProps {
  chatKey: string;
  item: ChatItem;
}

export const ToolCard = memo(function ToolCard({ chatKey, item }: ToolCardProps) {
  return (
    <View style={styles.card}>
      <ToolRow chatKey={chatKey} item={item} />
    </View>
  );
});

export interface ToolGroupProps {
  chatKey: string;
  items: ChatItem[];
  summary: string;
}

function sameTools(previous: ChatItem[], next: ChatItem[]): boolean {
  if (previous.length !== next.length) return false;
  for (let i = 0; i < previous.length; i += 1) {
    if (previous[i] !== next[i]) return false;
  }
  return true;
}

export const ToolGroup = memo(
  function ToolGroup({
    chatKey,
    items,
    summary,
  }: ToolGroupProps) {
    const anyRunning = items.some((item) => item.tool?.status === "running");
    const [chosen, setChosen] = useState<boolean | null>(null);
    const open = chosen ?? anyRunning;
    const last = items[items.length - 1];
    const age = last ? formatAge(last.at, Date.now()) : "";

    return (
      <View style={styles.card}>
        <Pressable
          style={({ pressed }) => [styles.groupHead, pressed ? styles.pressed : null]}
          onPress={() => setChosen(!open)}
          accessibilityRole="button"
          accessibilityLabel={`${summary}. ${open ? "Hide" : "Show"} tool steps`}
          accessibilityState={{ expanded: open }}
        >
          <Icon
            name="ch"
            size={16}
            color={colors.muted}
            style={{ transform: [{ rotate: open ? "90deg" : "0deg" }] }}
          />
          <Text style={styles.groupSummary} numberOfLines={1}>
            {summary}
          </Text>
          {age ? <Text style={styles.groupAge}>{age}</Text> : null}
        </Pressable>
        {open
          ? items.map((item) => (
              <ToolRow
                key={item.id}
                chatKey={chatKey}
                item={item}
                inset
                divided
              />
            ))
          : null}
      </View>
    );
  },
  (previous, next) =>
    previous.chatKey === next.chatKey &&
    previous.summary === next.summary &&
    sameTools(previous.items, next.items),
);

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.slotBackground,
    borderRadius: radii.chip,
    marginBottom: spacing.x16,
    overflow: "hidden",
  },
  groupHead: {
    minHeight: 44,
    paddingHorizontal: spacing.x12,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  groupSummary: {
    flex: 1,
    minWidth: 0,
    fontFamily: fontFamilies.regular,
    fontSize: 14,
    lineHeight: 20,
    color: colors.muted,
  },
  groupAge: {
    ...typography.small,
    color: colors.dim,
  },
  toolRow: {
    minHeight: 40,
    paddingVertical: spacing.x8,
    paddingHorizontal: spacing.x12,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.x8,
  },
  toolRowInset: {
    paddingLeft: 38,
  },
  divided: {},
  toolTitle: {
    ...typography.small,
    flex: 1,
    minWidth: 0,
    color: colors.muted,
  },
  toolError: {
    color: colors.blocked,
  },
  added: {
    ...typography.small,
    color: colors.added,
  },
  removed: {
    ...typography.small,
    color: colors.removed,
  },
  pressed: {
    opacity: 0.7,
  },
  detail: {
    borderTopWidth: 1,
    borderTopColor: colors.divider,
    backgroundColor: colors.terminal,
    padding: spacing.x12,
    gap: spacing.x8,
  },
  detailInset: {
    paddingLeft: 38,
  },
  detailSection: {
    gap: spacing.x4,
    marginBottom: spacing.x8,
  },
  detailLabel: {
    ...typography.smallMedium,
    color: colors.muted,
  },
  detailScroll: {
    maxHeight: 220,
    backgroundColor: colors.background,
    borderRadius: radii.chip,
    padding: 8,
  },
  detailText: {
    ...typography.mono,
    color: "#d6d6f5",
  },
  diffAdd: {
    color: colors.added,
  },
  diffDel: {
    color: colors.removed,
  },
  detailMuted: {
    ...typography.small,
    color: colors.dim,
  },
  detailError: {
    ...typography.small,
    color: colors.blocked,
  },
  retry: {
    minHeight: 44,
    justifyContent: "center",
  },
  retryLabel: {
    ...typography.smallMedium,
    color: colors.accent,
  },
  noDetail: {
    ...typography.small,
    color: colors.dim,
  },
});

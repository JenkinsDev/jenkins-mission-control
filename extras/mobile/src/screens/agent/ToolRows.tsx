import { memo, useCallback, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { useCore } from "../../app/hooks";
import type { ChatItem, ToolDetail } from "../../core/protocol.ts";
import { Icon, fontFamilies, rd, typography } from "../../ui";
import { errorMessage } from "./text";

interface ToolRowProps {
  chatKey: string;
  item: ChatItem;
  /** A hairline above the row, between the rows of a tool run. */
  divided?: boolean;
}

/** Done, still running or failed, at the start of a tool row. */
function ToolStatus({ status }: { status: "running" | "ok" | "error" }) {
  if (status === "running") {
    return <ActivityIndicator size={14} color={rd.running} style={styles.mark} />;
  }
  if (status === "error") return <View style={[styles.mark, styles.errorDot]} />;
  return (
    <View style={styles.mark}>
      <Icon name="check" size={14} color={rd.running} />
    </View>
  );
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

export function ToolRow({ chatKey, item, divided = false }: ToolRowProps) {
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
        style={({ pressed }) => [styles.toolRow, pressed ? styles.pressed : null]}
        onPress={toggle}
        accessibilityRole="button"
        accessibilityLabel={`${tool.title}. ${tool.status}. Show tool detail`}
        accessibilityState={{ expanded: open }}
      >
        <ToolStatus status={tool.status} />
        <Text
          style={[styles.toolTitle, tool.status === "error" ? styles.toolError : null]}
          numberOfLines={1}
        >
          {tool.title}
        </Text>
        {tool.added !== undefined ? <Text style={styles.added}>+{tool.added}</Text> : null}
        {tool.removed !== undefined ? <Text style={styles.removed}>-{tool.removed}</Text> : null}
      </Pressable>
      {open ? (
        <View style={styles.detail}>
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
  /** The turn card ends here, so its own edge closes the rows. */
  end?: boolean;
}

export const ToolCard = memo(function ToolCard({ chatKey, item, end = false }: ToolCardProps) {
  return (
    <View style={[styles.act, end ? styles.actEnd : null]}>
      <ToolRow chatKey={chatKey} item={item} />
    </View>
  );
});

export interface ToolGroupProps {
  chatKey: string;
  items: ChatItem[];
  summary: string;
  end?: boolean;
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
    end = false,
  }: ToolGroupProps) {
    const anyRunning = items.some((item) => item.tool?.status === "running");
    const [chosen, setChosen] = useState<boolean | null>(null);
    // A run opens while a step is still going, then folds to its summary.
    const open = chosen ?? anyRunning;

    return (
      <View style={[styles.act, end ? styles.actEnd : null]}>
        <Pressable
          style={({ pressed }) => [styles.toolRow, pressed ? styles.pressed : null]}
          onPress={() => setChosen(!open)}
          accessibilityRole="button"
          accessibilityLabel={`${summary}. ${open ? "Hide" : "Show"} tool steps`}
          accessibilityState={{ expanded: open }}
        >
          <View style={[styles.mark, { transform: [{ rotate: open ? "90deg" : "0deg" }] }]}>
            <Icon name="ch" size={14} color={rd.dim} />
          </View>
          <Text style={styles.groupSummary} numberOfLines={1}>
            {summary}
          </Text>
        </Pressable>
        {open
          ? items.map((item) => <ToolRow key={item.id} chatKey={chatKey} item={item} divided />)
          : null}
      </View>
    );
  },
  (previous, next) =>
    previous.chatKey === next.chatKey &&
    previous.summary === next.summary &&
    previous.end === next.end &&
    sameTools(previous.items, next.items),
);

const HAIRLINE = "rgba(255,255,255,0.06)";

const styles = StyleSheet.create({
  // A tool or a run of tools inside a turn card, edge to edge between hairlines.
  act: {
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: HAIRLINE,
  },
  actEnd: {
    borderBottomWidth: 0,
  },
  divided: {
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.04)",
  },
  toolRow: {
    minHeight: 38,
    paddingVertical: 9,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  mark: {
    width: 14,
    height: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  errorDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginHorizontal: 3,
    backgroundColor: rd.needs,
  },
  toolTitle: {
    flex: 1,
    minWidth: 0,
    fontFamily: fontFamilies.regular,
    fontSize: 13.5,
    lineHeight: 18,
    color: rd.muted,
  },
  toolError: {
    color: rd.needs,
  },
  groupSummary: {
    flex: 1,
    minWidth: 0,
    fontFamily: fontFamilies.regular,
    fontSize: 13.5,
    lineHeight: 18,
    color: rd.dim,
  },
  added: {
    fontFamily: fontFamilies.medium,
    fontSize: 12.5,
    lineHeight: 16,
    color: rd.running,
  },
  removed: {
    fontFamily: fontFamilies.medium,
    fontSize: 12.5,
    lineHeight: 16,
    color: rd.needs,
  },
  pressed: {
    opacity: 0.7,
  },
  detail: {
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.04)",
    backgroundColor: "rgba(0,0,0,0.22)",
    paddingVertical: 12,
    paddingHorizontal: 14,
    gap: 8,
  },
  detailSection: {
    gap: 4,
    marginBottom: 8,
  },
  detailLabel: {
    fontFamily: fontFamilies.medium,
    fontSize: 12,
    lineHeight: 16,
    color: rd.faint,
  },
  detailScroll: {
    maxHeight: 220,
    backgroundColor: "#0b0c14",
    borderRadius: 9,
    padding: 8,
  },
  detailText: {
    ...typography.mono,
    color: "#d6d6f5",
  },
  diffAdd: {
    color: rd.running,
  },
  diffDel: {
    color: rd.needs,
  },
  detailMuted: {
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    lineHeight: 17,
    color: rd.dim,
  },
  detailError: {
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    lineHeight: 17,
    color: rd.needs,
  },
  retry: {
    minHeight: 44,
    justifyContent: "center",
  },
  retryLabel: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 13.5,
    lineHeight: 18,
    color: rd.text,
  },
  noDetail: {
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    lineHeight: 17,
    color: rd.dim,
  },
});

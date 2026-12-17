import { useMemo, useState, type ReactNode } from "react";
import {
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { colors, fontFamilies, radii, typography } from "../../ui";
import {
  parseInline,
  parseMarkdown,
  parseTable,
  type Block,
  type Inline,
  type ListItem,
} from "./markdown";

function openLink(url: string): void {
  Linking.openURL(url).catch(() => {});
}

function inlineParts(
  parts: Inline[],
  keyPrefix: string,
  onLink: (url: string) => void,
): ReactNode[] {
  return parts.map((part, index) => {
    const key = `${keyPrefix}-${index}`;
    if (part.type === "text") return part.text;
    if (part.type === "code") {
      return (
        <Text key={key} style={styles.inlineCode}>
          {part.text}
        </Text>
      );
    }
    if (part.type === "strong") {
      return (
        <Text key={key} style={styles.bold}>
          {inlineParts(part.parts, key, onLink)}
        </Text>
      );
    }
    if (part.type === "em") {
      return (
        <Text key={key} style={styles.italic}>
          {inlineParts(part.parts, key, onLink)}
        </Text>
      );
    }
    return (
      <Text
        key={key}
        style={styles.link}
        accessibilityRole="link"
        onPress={() => onLink(part.url)}
      >
        {part.text}
      </Text>
    );
  });
}

function ListBlock({
  items,
  onLink,
  compact,
}: {
  items: ListItem[];
  onLink: (url: string) => void;
  compact: boolean;
}) {
  return (
    <View style={styles.list}>
      {items.map((item, index) => (
        <View
          key={index}
          style={[styles.listItem, { paddingLeft: item.depth * 14 }]}
        >
          <Text
            style={[
              styles.listMarker,
              compact ? styles.paragraphCompact : null,
              item.ordered ? styles.listNumber : null,
            ]}
          >
            {item.ordered ? `${item.marker}.` : item.marker}
          </Text>
          <Text
            style={[
              styles.listText,
              compact ? styles.paragraphCompact : null,
            ]}
          >
            {inlineParts(item.parts, `l-${index}`, onLink)}
          </Text>
        </View>
      ))}
    </View>
  );
}

function TableBlock({
  text,
  onLink,
}: {
  text: string;
  onLink: (url: string) => void;
}) {
  const rows = useMemo(() => parseTable(text), [text]);
  const columns = rows.reduce((max, row) => Math.max(max, row.length), 0);
  const [viewport, setViewport] = useState(0);
  if (rows.length === 0 || columns === 0) return null;
  return (
    <View
      onLayout={(event) => {
        const next = Math.round(event.nativeEvent.layout.width);
        if (next !== viewport) setViewport(next);
      }}
    >
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View style={[styles.tableWrap, { width: Math.max(viewport, columns * 88) }]}>
          {rows.map((row, rowIndex) => (
            <View
              key={rowIndex}
              style={[
                styles.tableRow,
                rowIndex < rows.length - 1 ? styles.tableRowBorder : null,
              ]}
            >
              {Array.from({ length: columns }, (_, cellIndex) => (
                <Text
                  key={cellIndex}
                  style={[
                    styles.tableCell,
                    rowIndex === 0 ? styles.tableHeadCell : null,
                  ]}
                >
                  {inlineParts(
                    parseInline(row[cellIndex] ?? ""),
                    `t-${rowIndex}-${cellIndex}`,
                    onLink,
                  )}
                </Text>
              ))}
            </View>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

function BlockView({
  block,
  index,
  onLink,
  compact,
}: {
  block: Block;
  index: number;
  onLink: (url: string) => void;
  compact: boolean;
}) {
  if (block.type === "paragraph") {
    return (
      <Text
        style={[styles.paragraph, compact ? styles.paragraphCompact : null]}
      >
        {inlineParts(block.parts, `p-${index}`, onLink)}
      </Text>
    );
  }
  if (block.type === "heading") {
    return (
      <Text style={styles.heading}>
        {inlineParts(block.parts, `h-${index}`, onLink)}
      </Text>
    );
  }
  if (block.type === "code") {
    return (
      <View style={styles.codeBlock}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <Text style={styles.codeText} selectable>
            {block.text}
          </Text>
        </ScrollView>
      </View>
    );
  }
  if (block.type === "list") {
    return <ListBlock items={block.items} onLink={onLink} compact={compact} />;
  }
  return <TableBlock text={block.text} onLink={onLink} />;
}

function blockGap(
  current: Block,
  previous: Block | undefined,
  compact: boolean,
): number {
  if (!previous) return 0;
  if (current.type === "heading") return compact ? 14 : 18;
  if (previous.type === "heading") return compact ? 5 : 6;
  return compact ? 8 : 10;
}

export function MarkdownText({
  text,
  onLink = openLink,
  compact = false,
}: {
  text: string;
  onLink?: (url: string) => void;
  compact?: boolean;
}) {
  const blocks = useMemo(() => parseMarkdown(text), [text]);
  return (
    <View>
      {blocks.map((block, index) => (
        <View
          key={index}
          style={{ marginTop: blockGap(block, blocks[index - 1], compact) }}
        >
          <BlockView
            block={block}
            index={index}
            onLink={onLink}
            compact={compact}
          />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  paragraph: {
    ...typography.body,
    lineHeight: 23,
    color: colors.text,
  },
  paragraphCompact: {
    fontSize: 13.5,
    lineHeight: 20,
  },
  heading: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 12.5,
    lineHeight: 16,
    letterSpacing: 0.75,
    textTransform: "uppercase",
    color: colors.muted,
  },
  inlineCode: {
    fontFamily: fontFamilies.mono,
    fontSize: 13,
    lineHeight: 19,
    color: colors.text,
    backgroundColor: "rgba(255,255,255,0.07)",
    borderRadius: 5,
    paddingHorizontal: 4,
  },
  bold: {
    fontFamily: fontFamilies.semiBold,
  },
  italic: {
    fontStyle: "italic",
  },
  link: {
    color: colors.accent,
    textDecorationLine: "underline",
  },
  codeBlock: {
    backgroundColor: colors.terminal,
    borderRadius: radii.chip,
    borderWidth: 1,
    borderColor: colors.divider,
    padding: 10,
  },
  codeText: {
    ...typography.mono,
    fontSize: 12,
    lineHeight: 18,
    color: "#d6d6f5",
  },
  tableWrap: {
    backgroundColor: "rgba(255,255,255,0.03)",
    borderWidth: 1,
    borderColor: colors.divider,
    borderRadius: radii.chip,
    overflow: "hidden",
  },
  tableRow: {
    flexDirection: "row",
    alignItems: "stretch",
  },
  tableRowBorder: {
    borderBottomWidth: 1,
    borderBottomColor: colors.divider,
  },
  tableCell: {
    flex: 1,
    minWidth: 0,
    paddingVertical: 7,
    paddingHorizontal: 10,
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    lineHeight: 19,
    color: colors.text,
    textAlign: "left",
  },
  tableHeadCell: {
    fontFamily: fontFamilies.semiBold,
    color: colors.muted,
  },
  list: {
    gap: 5,
  },
  listItem: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
  },
  listMarker: {
    ...typography.body,
    lineHeight: 23,
    color: colors.muted,
    minWidth: 14,
  },
  listNumber: {
    minWidth: 22,
  },
  listText: {
    ...typography.body,
    lineHeight: 23,
    flex: 1,
    minWidth: 0,
    color: colors.text,
  },
});

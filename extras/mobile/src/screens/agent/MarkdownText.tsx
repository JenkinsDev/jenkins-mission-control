import { useMemo, type ReactNode } from "react";
import {
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { colors, fontFamilies, radii, spacing, typography } from "../../ui";
import { parseMarkdown, type Block, type Inline, type ListItem } from "./markdown";

function openLink(url: string): void {
  Linking.openURL(url).catch(() => {});
}

function inlineParts(parts: Inline[], keyPrefix: string): ReactNode[] {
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
          {inlineParts(part.parts, key)}
        </Text>
      );
    }
    if (part.type === "em") {
      return (
        <Text key={key} style={styles.italic}>
          {inlineParts(part.parts, key)}
        </Text>
      );
    }
    return (
      <Text
        key={key}
        style={styles.link}
        accessibilityRole="link"
        onPress={() => openLink(part.url)}
      >
        {part.text}
      </Text>
    );
  });
}

function headingStyle(level: number) {
  if (level <= 1) return styles.h1;
  if (level === 2) return styles.h2;
  if (level === 3) return styles.h3;
  return styles.h4;
}

function ListBlock({ items }: { items: ListItem[] }) {
  return (
    <View style={styles.list}>
      {items.map((item, index) => (
        <View
          key={index}
          style={[styles.listItem, { paddingLeft: item.depth * 14 }]}
        >
          <Text style={[styles.listMarker, item.ordered ? styles.listNumber : null]}>
            {item.ordered ? `${item.marker}.` : item.marker}
          </Text>
          <Text style={styles.listText}>{inlineParts(item.parts, `l-${index}`)}</Text>
        </View>
      ))}
    </View>
  );
}

function BlockView({ block, index }: { block: Block; index: number }) {
  if (block.type === "paragraph") {
    return (
      <Text style={styles.paragraph}>{inlineParts(block.parts, `p-${index}`)}</Text>
    );
  }
  if (block.type === "heading") {
    return (
      <Text style={[styles.heading, headingStyle(block.level)]}>
        {inlineParts(block.parts, `h-${index}`)}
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
    return <ListBlock items={block.items} />;
  }
  return (
    <View style={styles.tableBlock}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <Text style={styles.tableText} selectable>
          {block.text}
        </Text>
      </ScrollView>
    </View>
  );
}

export function MarkdownText({ text }: { text: string }) {
  const blocks = useMemo(() => parseMarkdown(text), [text]);
  return (
    <View>
      {blocks.map((block, index) => (
        <BlockView key={index} block={block} index={index} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  paragraph: {
    ...typography.body,
    color: colors.text,
  },
  heading: {
    fontFamily: fontFamilies.semiBold,
    color: colors.text,
    marginTop: spacing.x8,
    marginBottom: spacing.x4,
  },
  h1: {
    fontSize: 19,
    lineHeight: 25,
  },
  h2: {
    fontSize: 17,
    lineHeight: 23,
  },
  h3: {
    fontSize: 16,
    lineHeight: 22,
  },
  h4: {
    ...typography.label,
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
    marginTop: spacing.x8,
    marginBottom: spacing.x4,
  },
  codeText: {
    ...typography.mono,
    fontSize: 12,
    lineHeight: 18,
    color: "#d6d6f5",
  },
  tableBlock: {
    backgroundColor: "rgba(255,255,255,0.04)",
    borderRadius: radii.chip,
    padding: 10,
    marginTop: spacing.x8,
    marginBottom: spacing.x4,
  },
  tableText: {
    ...typography.mono,
    fontSize: 12,
    lineHeight: 18,
    color: colors.text,
  },
  list: {
    marginTop: spacing.x4,
    gap: 3,
  },
  listItem: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
  },
  listMarker: {
    ...typography.body,
    color: colors.muted,
    minWidth: 14,
  },
  listNumber: {
    minWidth: 22,
  },
  listText: {
    ...typography.body,
    flex: 1,
    minWidth: 0,
  },
});

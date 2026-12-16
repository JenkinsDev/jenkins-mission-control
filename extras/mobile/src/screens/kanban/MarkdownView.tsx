import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { colors, fontFamilies, radii, spacing } from '../../ui/index';
import { parseMarkdown, type Inline } from './markdown.ts';

export interface MarkdownProps {
  text: string;
  color?: string;
  size?: number;
  lineHeight?: number;
}

function InlineSpans({ inlines, color }: { inlines: Inline[]; color: string }) {
  return (
    <>
      {inlines.map((inline, index) => {
        if (inline.kind === 'code') {
          return (
            <Text key={index} style={styles.inlineCode}>
              {inline.text}
            </Text>
          );
        }
        if (inline.kind === 'bold') {
          return (
            <Text key={index} style={[styles.bold, { color }]}>
              {inline.text}
            </Text>
          );
        }
        if (inline.kind === 'italic') {
          return (
            <Text key={index} style={[styles.italic, { color }]}>
              {inline.text}
            </Text>
          );
        }
        if (inline.kind === 'link') {
          return (
            <Text key={index} style={styles.link}>
              {inline.text}
            </Text>
          );
        }
        return (
          <Text key={index} style={{ color }}>
            {inline.text}
          </Text>
        );
      })}
    </>
  );
}

export function Markdown({ text, color = colors.text, size = 15, lineHeight = 22 }: MarkdownProps) {
  const blocks = parseMarkdown(text);
  const base = { color, fontSize: size, lineHeight };
  return (
    <View style={styles.root}>
      {blocks.map((block, index) => {
        if (block.kind === 'paragraph') {
          return (
            <Text key={index} style={[styles.paragraph, base]}>
              <InlineSpans inlines={block.inlines} color={color} />
            </Text>
          );
        }
        if (block.kind === 'heading') {
          const headingSize = block.level <= 1 ? 20 : block.level === 2 ? 18 : 16;
          return (
            <Text
              key={index}
              style={[
                styles.heading,
                { color, fontSize: headingSize, lineHeight: headingSize + 6 },
              ]}
            >
              <InlineSpans inlines={block.inlines} color={color} />
            </Text>
          );
        }
        if (block.kind === 'code') {
          return (
            <ScrollView key={index} horizontal showsHorizontalScrollIndicator={false} style={styles.codeBlock}>
              <Text style={styles.codeText}>{block.text}</Text>
            </ScrollView>
          );
        }
        if (block.kind === 'list') {
          return (
            <View key={index} style={styles.list}>
              {block.items.map((item, itemIndex) => (
                <View key={itemIndex} style={styles.listItem}>
                  <Text style={[styles.marker, { color: colors.muted, fontSize: size, lineHeight }]}>
                    {item.marker}
                  </Text>
                  <Text style={[styles.listText, base]}>
                    <InlineSpans inlines={item.inlines} color={color} />
                  </Text>
                </View>
              ))}
            </View>
          );
        }
        if (block.kind === 'quote') {
          return (
            <View key={index} style={styles.quote}>
              <Text style={[styles.quoteText, base]}>
                <InlineSpans inlines={block.inlines} color={colors.muted} />
              </Text>
            </View>
          );
        }
        return <View key={index} style={styles.rule} />;
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    gap: 8,
  },
  paragraph: {
    fontFamily: fontFamilies.regular,
  },
  heading: {
    fontFamily: fontFamilies.semiBold,
  },
  bold: {
    fontFamily: fontFamilies.semiBold,
  },
  italic: {
    fontStyle: 'italic',
  },
  inlineCode: {
    fontFamily: fontFamilies.mono,
    fontSize: 13,
    color: '#d6d6f5',
    backgroundColor: 'rgba(255,255,255,0.07)',
    borderRadius: 5,
  },
  link: {
    color: colors.accent,
    textDecorationLine: 'underline',
  },
  codeBlock: {
    backgroundColor: colors.terminal,
    borderRadius: radii.chip,
    paddingHorizontal: spacing.x12,
    paddingVertical: spacing.x8,
  },
  codeText: {
    fontFamily: fontFamilies.mono,
    fontSize: 12,
    lineHeight: 18,
    color: '#d6d6f5',
  },
  list: {
    gap: 4,
  },
  listItem: {
    flexDirection: 'row',
    gap: spacing.x8,
    alignItems: 'flex-start',
  },
  marker: {
    fontFamily: fontFamilies.medium,
    minWidth: 18,
  },
  listText: {
    flex: 1,
    minWidth: 0,
    fontFamily: fontFamilies.regular,
  },
  quote: {
    borderLeftWidth: 2,
    borderColor: colors.panelBorder,
    paddingLeft: spacing.x12,
  },
  quoteText: {
    fontStyle: 'italic',
    fontFamily: fontFamilies.regular,
  },
  rule: {
    height: 1,
    backgroundColor: colors.divider,
    marginVertical: spacing.x4,
  },
});

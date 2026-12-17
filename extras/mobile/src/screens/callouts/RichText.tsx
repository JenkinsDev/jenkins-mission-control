import { useMemo, type ReactNode } from 'react';
import {
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
  type StyleProp,
  type TextStyle,
} from 'react-native';

import { fontFamilies, rd } from '../../ui';
import {
  parseInline,
  parseMarkdown,
  type Block,
  type Inline,
} from '../agent/markdown.ts';

export interface InlineRichProps {
  text?: string;
  parts?: Inline[];
  style?: StyleProp<TextStyle>;
  onLink: (url: string) => void;
  boldColor?: string;
  /** Clamps the text, like the mock's -webkit-line-clamp. */
  numberOfLines?: number;
}

function inlineNodes(
  parts: Inline[],
  onLink: (url: string) => void,
  keyPrefix: string,
  boldColor?: string,
): ReactNode[] {
  return parts.map((part, index) => {
    const key = `${keyPrefix}-${index}`;
    if (part.type === 'text') return part.text;
    if (part.type === 'code') {
      return (
        <Text key={key} style={styles.inlineCode}>
          {part.text}
        </Text>
      );
    }
    if (part.type === 'strong') {
      return (
        <Text
          key={key}
          style={[styles.bold, boldColor ? { color: boldColor } : null]}
        >
          {inlineNodes(part.parts, onLink, key, boldColor)}
        </Text>
      );
    }
    if (part.type === 'em') {
      return (
        <Text key={key} style={styles.italic}>
          {inlineNodes(part.parts, onLink, key, boldColor)}
        </Text>
      );
    }
    const handlePress = (event: GestureResponderEvent) => {
      event.stopPropagation?.();
      onLink(part.url);
    };
    return (
      <Text
        key={key}
        style={styles.link}
        accessibilityRole="link"
        onPress={handlePress}
      >
        {part.text}
      </Text>
    );
  });
}

export function InlineRichText({
  text,
  parts,
  style,
  onLink,
  boldColor,
  numberOfLines,
}: InlineRichProps) {
  const nodes = useMemo(
    () => parts ?? parseInline(text ?? ''),
    [parts, text],
  );
  return (
    <Text style={style} numberOfLines={numberOfLines} ellipsizeMode={numberOfLines ? 'tail' : undefined}>
      {inlineNodes(nodes, onLink, 'i', boldColor)}
    </Text>
  );
}

function BlockView({
  block,
  onLink,
  index,
}: {
  block: Block;
  onLink: (url: string) => void;
  index: number;
}) {
  if (block.type === 'paragraph') {
    return (
      <Text style={styles.paragraph}>
        {inlineNodes(block.parts, onLink, `p-${index}`, rd.text)}
      </Text>
    );
  }
  if (block.type === 'heading') {
    return (
      <Text style={[styles.paragraph, styles.heading]}>
        {inlineNodes(block.parts, onLink, `h-${index}`, rd.text)}
      </Text>
    );
  }
  if (block.type === 'code') {
    return <Text style={styles.codeBlock}>{block.text}</Text>;
  }
  if (block.type === 'list') {
    return (
      <View style={styles.list}>
        {block.items.map((item, itemIndex) => {
          const marker = item.ordered ? `${item.marker}.` : '\u2022';
          return (
            <View key={itemIndex} style={styles.listItem}>
              <Text style={[styles.listMarker, styles.paragraph]}>{marker}</Text>
              <Text style={[styles.listText, styles.paragraph]}>
                {inlineNodes(item.parts, onLink, `l-${index}-${itemIndex}`, rd.text)}
              </Text>
            </View>
          );
        })}
      </View>
    );
  }
  return <Text style={styles.paragraph}>{block.text}</Text>;
}

export function LinkNotice({ message }: { message: string | null }) {
  if (!message) return null;
  return <Text style={styles.linkError}>{message}</Text>;
}

export function CalloutBody({
  text,
  onLink,
}: {
  text: string;
  onLink: (url: string) => void;
}) {
  const blocks = useMemo(() => parseMarkdown(text), [text]);
  return (
    <View style={styles.mdb}>
      {blocks.map((block, index) => (
        <View
          key={index}
          style={index < blocks.length - 1 ? styles.blockGap : null}
        >
          <BlockView block={block} onLink={onLink} index={index} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  mdb: {
    marginTop: 12,
    marginBottom: 8,
  },
  blockGap: {
    marginBottom: 8,
  },
  paragraph: {
    fontFamily: fontFamilies.regular,
    fontSize: 14,
    lineHeight: 20,
    color: rd.muted,
  },
  heading: {
    fontFamily: fontFamilies.semiBold,
    color: rd.text,
  },
  inlineCode: {
    fontFamily: fontFamilies.mono,
    fontSize: 12.5,
    lineHeight: 17,
    backgroundColor: 'rgba(255,255,255,0.07)',
    borderRadius: 4,
    paddingHorizontal: 4,
    paddingVertical: 1,
  },
  bold: {
    fontFamily: fontFamilies.semiBold,
  },
  italic: {
    fontStyle: 'italic',
  },
  link: {
    textDecorationLine: 'underline',
  },
  list: {
    paddingLeft: 18,
  },
  listItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 4,
  },
  listMarker: {
    width: 18,
    marginLeft: -18,
    fontFamily: fontFamilies.regular,
  },
  listText: {
    flex: 1,
    minWidth: 0,
  },
  codeBlock: {
    fontFamily: fontFamilies.mono,
    fontSize: 12.5,
    lineHeight: 17,
    color: rd.muted,
    backgroundColor: 'rgba(255,255,255,0.07)',
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  linkError: {
    marginTop: 3,
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    lineHeight: 17,
    color: rd.needs,
  },
});

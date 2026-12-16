// A small Markdown reader for card descriptions and notes. No HTML, no raw tags.

export type InlineKind = 'text' | 'code' | 'bold' | 'italic' | 'link';

export interface Inline {
  kind: InlineKind;
  text: string;
  href?: string;
}

export interface ListItem {
  marker: string;
  inlines: Inline[];
}

export type Block =
  | { kind: 'paragraph'; inlines: Inline[] }
  | { kind: 'heading'; level: number; inlines: Inline[] }
  | { kind: 'code'; language: string; text: string }
  | { kind: 'list'; ordered: boolean; items: ListItem[] }
  | { kind: 'quote'; inlines: Inline[] }
  | { kind: 'rule' };

function parseInline(text: string): Inline[] {
  const out: Inline[] = [];
  let plain = '';
  const flush = () => {
    if (plain) {
      out.push({ kind: 'text', text: plain });
      plain = '';
    }
  };
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === '\\' && i + 1 < text.length) {
      plain += text[i + 1];
      i += 2;
      continue;
    }
    if (ch === '`') {
      const end = text.indexOf('`', i + 1);
      if (end > i + 1) {
        flush();
        out.push({ kind: 'code', text: text.slice(i + 1, end) });
        i = end + 1;
        continue;
      }
    }
    if (ch === '[') {
      const close = text.indexOf('](', i + 1);
      const end = close < 0 ? -1 : text.indexOf(')', close + 2);
      if (close > i + 1 && end > close + 2) {
        const label = text.slice(i + 1, close);
        const href = text.slice(close + 2, end).trim();
        flush();
        out.push({ kind: 'link', text: label || href, href });
        i = end + 1;
        continue;
      }
    }
    if ((ch === '*' || ch === '_') && text[i + 1] === ch) {
      const marker = ch + ch;
      const end = text.indexOf(marker, i + 2);
      if (end > i + 2) {
        flush();
        out.push({ kind: 'bold', text: text.slice(i + 2, end) });
        i = end + 2;
        continue;
      }
    }
    if (ch === '*' || ch === '_') {
      const next = text[i + 1];
      if (next && !/\s/.test(next)) {
        const end = text.indexOf(ch, i + 1);
        if (end > i + 1 && !/\s/.test(text[end - 1])) {
          flush();
          out.push({ kind: 'italic', text: text.slice(i + 1, end) });
          i = end + 1;
          continue;
        }
      }
    }
    plain += ch;
    i += 1;
  }
  flush();
  return out;
}

function isRule(line: string): boolean {
  const compact = line.replace(/\s+/g, '');
  return compact.length >= 3 && /^(-{3,}|\*{3,}|_{3,})$/.test(compact);
}

export function parseMarkdown(source: string): Block[] {
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  const blocks: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i += 1;
      continue;
    }
    if (line.trimStart().startsWith('```')) {
      const language = line.trimStart().slice(3).trim();
      const body: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trimStart().startsWith('```')) {
        body.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push({ kind: 'code', language, text: body.join('\n') });
      continue;
    }
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      blocks.push({
        kind: 'heading',
        level: heading[1].length,
        inlines: parseInline(heading[2].trim()),
      });
      i += 1;
      continue;
    }
    if (isRule(line.trim())) {
      blocks.push({ kind: 'rule' });
      i += 1;
      continue;
    }
    if (line.trimStart().startsWith('>')) {
      const quote: string[] = [];
      while (i < lines.length && lines[i].trimStart().startsWith('>')) {
        quote.push(lines[i].trimStart().replace(/^>\s?/, ''));
        i += 1;
      }
      blocks.push({ kind: 'quote', inlines: parseInline(quote.join(' ').trim()) });
      continue;
    }
    const unordered = /^\s*[-*+]\s+(.*)$/.exec(line);
    const ordered = /^\s*(\d+)[.)]\s+(.*)$/.exec(line);
    if (unordered || ordered) {
      const isOrdered = Boolean(ordered);
      const items: ListItem[] = [];
      while (i < lines.length) {
        const current = lines[i];
        const nextOrdered = /^\s*(\d+)[.)]\s+(.*)$/.exec(current);
        const nextUnordered = /^\s*[-*+]\s+(.*)$/.exec(current);
        if (isOrdered && nextOrdered) {
          items.push({ marker: `${nextOrdered[1]}.`, inlines: parseInline(nextOrdered[2]) });
        } else if (!isOrdered && nextUnordered) {
          items.push({ marker: '•', inlines: parseInline(nextUnordered[1]) });
        } else {
          break;
        }
        i += 1;
      }
      blocks.push({ kind: 'list', ordered: isOrdered, items });
      continue;
    }
    const paragraph: string[] = [line.trim()];
    i += 1;
    while (i < lines.length) {
      const next = lines[i];
      if (!next.trim()) break;
      if (
        next.trimStart().startsWith('```') ||
        /^#{1,6}\s+/.test(next) ||
        isRule(next.trim()) ||
        next.trimStart().startsWith('>') ||
        /^\s*[-*+]\s+/.test(next) ||
        /^\s*\d+[.)]\s+/.test(next)
      ) {
        break;
      }
      paragraph.push(next.trim());
      i += 1;
    }
    blocks.push({ kind: 'paragraph', inlines: parseInline(paragraph.join(' ')) });
  }
  return blocks;
}

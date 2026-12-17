import { classifyLink } from "./links.ts";

export type Inline =
  | { type: "text"; text: string }
  | { type: "code"; text: string }
  | { type: "strong"; parts: Inline[] }
  | { type: "em"; parts: Inline[] }
  | { type: "link"; text: string; url: string };

export interface ListItem {
  marker: string;
  depth: number;
  ordered: boolean;
  parts: Inline[];
}

export type Block =
  | { type: "paragraph"; parts: Inline[] }
  | { type: "heading"; level: number; parts: Inline[] }
  | { type: "code"; language: string; text: string }
  | { type: "list"; items: ListItem[] }
  | { type: "table"; text: string };

const TABLE_SEPARATOR = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/;
const FENCE = /^\s*```(.*)$/;
const HEADING = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
const LIST_ITEM = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;

function isWordChar(ch: string | undefined): boolean {
  return !!ch && /[A-Za-z0-9]/.test(ch);
}

function safeUrl(url: string): boolean {
  return classifyLink(url).kind !== "none";
}

const BARE_URL = /^https?:\/\/[^\s<>"'`*]+/i;

function trimBareUrl(raw: string): string {
  let url = raw;
  while (url.length > 0) {
    const trimmed = url.replace(/[.,;:!?]+$/, "");
    if (trimmed !== url) {
      url = trimmed;
      continue;
    }
    const last = url[url.length - 1];
    const open = last === ")" ? "(" : last === "]" ? "[" : last === "}" ? "{" : null;
    if (!open) break;
    const opens = url.split(open).length - 1;
    const closes = url.split(last).length - 1;
    if (closes <= opens) break;
    url = url.slice(0, -1);
  }
  return url;
}

function findClosing(input: string, from: number, marker: string, wordBoundary: boolean): number {
  let index = from;
  while (index < input.length) {
    const found = input.indexOf(marker, index);
    if (found < 0) return -1;
    if (input[found - 1] === "\\") {
      index = found + marker.length;
      continue;
    }
    if (marker.length === 1 && wordBoundary) {
      const after = input[found + 1];
      if (isWordChar(after)) {
        index = found + 1;
        continue;
      }
    }
    return found;
  }
  return -1;
}

export function parseInline(input: string): Inline[] {
  const out: Inline[] = [];
  let text = "";
  const flush = () => {
    if (text.length > 0) {
      out.push({ type: "text", text });
      text = "";
    }
  };

  let i = 0;
  while (i < input.length) {
    const ch = input[i];

    if (ch === "\\" && i + 1 < input.length) {
      text += input[i + 1];
      i += 2;
      continue;
    }

    if (ch === "`") {
      const end = input.indexOf("`", i + 1);
      if (end > i + 1) {
        flush();
        out.push({ type: "code", text: input.slice(i + 1, end) });
        i = end + 1;
        continue;
      }
    }

    if (ch === "<") {
      const end = input.indexOf(">", i + 1);
      if (end > i + 1) {
        const target = input.slice(i + 1, end).trim();
        if (target && !/\s/.test(target) && safeUrl(target)) {
          flush();
          out.push({ type: "link", text: target, url: target });
          i = end + 1;
          continue;
        }
      }
    }

    if (ch === "h" || ch === "H") {
      const before = input[i - 1];
      if (i === 0 || !/[A-Za-z0-9_/:.-]/.test(before)) {
        const match = BARE_URL.exec(input.slice(i));
        if (match) {
          const url = trimBareUrl(match[0]);
          if (url && safeUrl(url)) {
            flush();
            out.push({ type: "link", text: url, url });
            i += url.length;
            continue;
          }
        }
      }
    }

    if (ch === "[") {
      const close = input.indexOf("]", i + 1);
      if (close > i + 1 && input[close + 1] === "(") {
        const end = input.indexOf(")", close + 2);
        if (end > close + 2) {
          const url = input.slice(close + 2, end).trim();
          if (safeUrl(url)) {
            flush();
            out.push({ type: "link", text: input.slice(i + 1, close), url });
            i = end + 1;
            continue;
          }
        }
      }
    }

    if (ch === "*" || ch === "_") {
      const double = input[i + 1] === ch;
      const marker = double ? ch + ch : ch;
      if (!double && ch === "_" && isWordChar(input[i - 1]) && isWordChar(input[i + 1])) {
        text += ch;
        i += 1;
        continue;
      }
      const close = findClosing(input, i + marker.length, marker, ch === "_");
      if (close > i + marker.length) {
        const inner = input.slice(i + marker.length, close);
        if (inner.trim().length > 0) {
          flush();
          const parts = parseInline(inner);
          out.push(double ? { type: "strong", parts } : { type: "em", parts });
          i = close + marker.length;
          continue;
        }
      }
      if (double) {
        text += marker;
        i += 2;
        continue;
      }
    }

    text += ch;
    i += 1;
  }
  flush();
  return out;
}

export function parseTable(text: string): string[][] {
  const rows: string[][] = [];
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  for (const line of lines) {
    if (line.trim() === "" || TABLE_SEPARATOR.test(line)) continue;
    const cells = line.split("|").map((cell) => cell.trim());
    if (cells.length > 0 && cells[0] === "") cells.shift();
    if (cells.length > 0 && cells[cells.length - 1] === "") cells.pop();
    if (cells.length > 0) rows.push(cells);
  }
  return rows;
}

function isBlockStart(lines: string[], index: number): boolean {
  const line = lines[index];
  if (line.trim() === "") return true;
  if (FENCE.test(line)) return true;
  if (HEADING.test(line)) return true;
  if (LIST_ITEM.test(line)) return true;
  if (
    line.includes("|") &&
    index + 1 < lines.length &&
    TABLE_SEPARATOR.test(lines[index + 1])
  ) {
    return true;
  }
  return false;
}

function isListContinuation(lines: string[], index: number): boolean {
  const line = lines[index];
  if (!/^\s/.test(line)) return false;
  if (line.trim() === "") return false;
  if (LIST_ITEM.test(line)) return false;
  if (FENCE.test(line)) return false;
  if (HEADING.test(line)) return false;
  if (
    line.includes("|") &&
    index + 1 < lines.length &&
    TABLE_SEPARATOR.test(lines[index + 1])
  ) {
    return false;
  }
  return true;
}

export function parseMarkdown(source: string): Block[] {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const blocks: Block[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    if (line.trim() === "") {
      i += 1;
      continue;
    }

    const fence = line.match(FENCE);
    if (fence) {
      const language = fence[1].trim();
      i += 1;
      const code: string[] = [];
      while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) {
        code.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push({ type: "code", language, text: code.join("\n") });
      continue;
    }

    const heading = line.match(HEADING);
    if (heading) {
      blocks.push({
        type: "heading",
        level: heading[1].length,
        parts: parseInline(heading[2]),
      });
      i += 1;
      continue;
    }

    if (
      line.includes("|") &&
      i + 1 < lines.length &&
      TABLE_SEPARATOR.test(lines[i + 1])
    ) {
      const tableLines = [line];
      i += 2;
      while (i < lines.length && lines[i].trim() !== "" && lines[i].includes("|")) {
        tableLines.push(lines[i]);
        i += 1;
      }
      blocks.push({ type: "table", text: tableLines.join("\n") });
      continue;
    }

    if (LIST_ITEM.test(line)) {
      const items: ListItem[] = [];
      while (i < lines.length) {
        const item = lines[i].match(LIST_ITEM);
        if (!item) break;
        const indent = item[1].replace(/\t/g, "  ").length;
        const ordered = /\d/.test(item[2]);
        const textLines = [item[3]];
        i += 1;
        while (i < lines.length && isListContinuation(lines, i)) {
          textLines.push(lines[i].trim());
          i += 1;
        }
        items.push({
          marker: ordered ? item[2].replace(/[.)]/, "") : "•",
          ordered,
          depth: Math.min(4, Math.floor(indent / 2)),
          parts: parseInline(textLines.join("\n")),
        });
      }
      blocks.push({ type: "list", items });
      continue;
    }

    const paragraph = [line.trim()];
    i += 1;
    while (i < lines.length && !isBlockStart(lines, i)) {
      paragraph.push(lines[i].trim());
      i += 1;
    }
    blocks.push({ type: "paragraph", parts: parseInline(paragraph.join("\n")) });
  }

  return blocks;
}

const PARSED_LIMIT = 400;
const parsed = new Map<string, Block[]>();

/**
 * parseMarkdown, remembered for the most recent texts. List rows are unmounted when they
 * scroll out of the window, so without this every message is parsed again on the way back.
 */
export function parseMarkdownCached(source: string): Block[] {
  const hit = parsed.get(source);
  if (hit) {
    parsed.delete(source);
    parsed.set(source, hit);
    return hit;
  }
  const blocks = parseMarkdown(source);
  parsed.set(source, blocks);
  if (parsed.size > PARSED_LIMIT) {
    const oldest = parsed.keys().next().value;
    if (oldest !== undefined) parsed.delete(oldest);
  }
  return blocks;
}

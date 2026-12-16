export interface TailInfo {
  options: number;
}

export interface TerminalTail {
  write(bytes: Uint8Array): void;
  reset(): void;
  text(): string;
  summary(): TailInfo;
}

function decoder() {
  let pending: number[] = [];
  return {
    reset(): void {
      pending = [];
    },
    decode(bytes: Uint8Array): string {
      const all =
        pending.length > 0 ? pending.concat(Array.from(bytes)) : Array.from(bytes);
      pending = [];
      let out = "";
      let i = 0;
      while (i < all.length) {
        const b0 = all[i];
        if (b0 < 0x80) {
          out += String.fromCharCode(b0);
          i += 1;
          continue;
        }
        let need = 0;
        let cp = 0;
        let min = 0;
        if ((b0 & 0xe0) === 0xc0) {
          need = 1;
          cp = b0 & 0x1f;
          min = 0x80;
        } else if ((b0 & 0xf0) === 0xe0) {
          need = 2;
          cp = b0 & 0x0f;
          min = 0x800;
        } else if ((b0 & 0xf8) === 0xf0) {
          need = 3;
          cp = b0 & 0x07;
          min = 0x10000;
        } else {
          out += "\uFFFD";
          i += 1;
          continue;
        }
        if (i + need >= all.length) {
          pending = all.slice(i);
          break;
        }
        let valid = true;
        for (let j = 1; j <= need; j += 1) {
          const next = all[i + j];
          if ((next & 0xc0) !== 0x80) {
            valid = false;
            break;
          }
          cp = (cp << 6) | (next & 0x3f);
        }
        if (!valid || cp < min || cp > 0x10ffff) {
          out += "\uFFFD";
          i += 1;
          continue;
        }
        out += String.fromCodePoint(cp);
        i += need + 1;
      }
      return out;
    },
  };
}

export function stripTerminal(text: string): string {
  let out = "";
  let lineStart = 0;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];

    if (ch === "\u001b") {
      const next = text[i + 1];
      if (next === "[") {
        let j = i + 2;
        while (j < text.length) {
          const code = text.charCodeAt(j);
          if (code >= 0x40 && code <= 0x7e) {
            j += 1;
            break;
          }
          j += 1;
        }
        i = j - 1;
        continue;
      }
      if (next === "]") {
        let j = i + 2;
        while (j < text.length) {
          if (text[j] === "\u0007") {
            j += 1;
            break;
          }
          if (text[j] === "\u001b" && text[j + 1] === "\\") {
            j += 2;
            break;
          }
          j += 1;
        }
        i = j - 1;
        continue;
      }
      if (next === "(" || next === ")" || next === "#") {
        i += 2;
        continue;
      }
      if (next === "P" || next === "^" || next === "_") {
        let j = i + 2;
        while (j < text.length) {
          if (text[j] === "\u001b" && text[j + 1] === "\\") {
            j += 2;
            break;
          }
          if (text[j] === "\u0007") {
            j += 1;
            break;
          }
          j += 1;
        }
        i = j - 1;
        continue;
      }
      if (next === undefined) break;
      i += 1;
      continue;
    }

    if (ch === "\r") {
      if (text[i + 1] === "\n") continue;
      out = out.slice(0, lineStart);
      continue;
    }
    if (ch === "\n") {
      out += "\n";
      lineStart = out.length;
      continue;
    }
    if (ch === "\b") {
      out = out.slice(0, -1);
      continue;
    }
    if (ch === "\t") {
      out += " ";
      continue;
    }
    const code = ch.charCodeAt(0);
    if (code < 0x20 || code === 0x7f) continue;
    out += ch;
  }

  return out;
}

const OPTION_LINE = /^\s*(?:[❯>»]\s*)?([1-9])[.)]\s+\S/;

/** A prompt drawn with cursor moves can hide its numbers, so these keys always show. */
export const MIN_OPTIONS = 5;

export function detectOptionCount(lines: string[]): number {
  const present = new Set<number>();
  for (const line of lines) {
    const match = line.match(OPTION_LINE);
    if (match) present.add(Number(match[1]));
  }
  let count = 0;
  while (count < 9 && present.has(count + 1)) count += 1;
  return Math.max(MIN_OPTIONS, count);
}

export function createTerminalTail(maxChars = 12000): TerminalTail {
  const utf8 = decoder();
  let raw = "";
  let cachedRaw = "";
  let cachedText = "";

  function text(): string {
    if (cachedRaw === raw) return cachedText;
    cachedRaw = raw;
    cachedText = stripTerminal(raw);
    return cachedText;
  }

  return {
    write(bytes: Uint8Array): void {
      if (bytes.length === 0) return;
      const decoded = utf8.decode(bytes);
      if (decoded.length === 0) return;
      raw = (raw + decoded).slice(-maxChars);
    },
    reset(): void {
      pendingReset();
    },
    text,
    summary(): TailInfo {
      const visible = text();
      const lines = visible.split("\n");
      return {
        options: detectOptionCount(lines.slice(Math.max(0, lines.length - 30))),
      };
    },
  };

  function pendingReset(): void {
    utf8.reset();
    raw = "";
    cachedRaw = "";
    cachedText = "";
  }
}

import { rd } from '../../ui';

export type CalloutStateKind = 'needs' | 'read' | 'done';

export interface CalloutState {
  kind: CalloutStateKind;
  label: string;
  sheetLabel: string;
}

export function calloutState(callout: {
  kind: 'decision' | 'note';
  closed_at: number | null;
  answer: string | null;
  read_at: number | null;
}): CalloutState {
  if (callout.kind === 'decision') {
    if (!callout.closed_at) {
      return { kind: 'needs', label: 'Open decision', sheetLabel: 'Open decision' };
    }
    if (callout.answer) {
      return {
        kind: 'done',
        label: `Answered \u201c${callout.answer}\u201d`,
        sheetLabel: 'Answered',
      };
    }
    return {
      kind: 'done',
      label: 'Closed without an answer',
      sheetLabel: 'Closed without an answer',
    };
  }
  if (!callout.read_at) {
    return { kind: 'read', label: 'Unread note', sheetLabel: 'Unread note' };
  }
  return { kind: 'done', label: 'Note, read', sheetLabel: 'Note, read' };
}

export function calloutStateColor(kind: CalloutStateKind): string {
  if (kind === 'needs') return rd.needs;
  if (kind === 'read') return rd.read;
  return rd.faint;
}

export function calloutStateWeight(kind: CalloutStateKind): 'semiBold' | 'medium' {
  return kind === 'done' ? 'medium' : 'semiBold';
}

/** Minutes rounded, as the mock's `ago` helper. */
export function ago(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  return m < 60 ? `${m} min ago` : `${Math.round(m / 60)} hr ago`;
}

export function calloutAge(createdAt: number, now: number): string {
  const minutes = Math.round((now - createdAt) / 60000);
  return minutes < 1 ? 'just now' : ago(minutes);
}

export function agentAge(since: number | null, now: number): string {
  const minutes = since === null ? 0 : Math.max(0, Math.round((now - since) / 60000));
  return ago(minutes);
}

export function leadOf(body: string): string {
  const line = body.split('\n').find((entry) => entry.trim() && !/^\s*(-|\d+\.)\s/.test(entry));
  return line ? line.trim() : '';
}

export function replyMessage(
  callout: { id: number; kind: 'decision' | 'note'; title: string },
  text: string,
): string {
  const noun = callout.kind === 'note' ? 'note' : 'decision';
  return `About your ${noun} #${callout.id} "${callout.title}": ${text}`;
}

export function programKey(program: string | null | undefined): string {
  const value = (program ?? '').trim().toLowerCase();
  if (!value) return '';
  if (value.startsWith('claude')) return 'claude';
  if (value.startsWith('codex')) return 'codex';
  if (value.startsWith('opencode')) return 'opencode';
  if (value.startsWith('antigravity')) return 'antigravity';
  return value;
}

function hexToRgb(hex: string): [number, number, number] | null {
  const value = hex.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(value)) {
    return [
      parseInt(value[0] + value[0], 16),
      parseInt(value[1] + value[1], 16),
      parseInt(value[2] + value[2], 16),
    ];
  }
  if (/^[0-9a-fA-F]{6}$/.test(value)) {
    return [
      parseInt(value.slice(0, 2), 16),
      parseInt(value.slice(2, 4), 16),
      parseInt(value.slice(4, 6), 16),
    ];
  }
  return null;
}

/** CSS color-mix(in srgb, color pct%, transparent). */
export function withAlpha(color: string, alpha: number): string {
  const rgb = hexToRgb(color);
  if (!rgb) return color;
  return `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${alpha})`;
}

/** CSS color-mix(in srgb, a pctA%, b). */
export function mixHex(a: string, pctA: number, b: string): string {
  const rgbA = hexToRgb(a);
  const rgbB = hexToRgb(b);
  if (!rgbA || !rgbB) return a;
  const t = Math.max(0, Math.min(1, pctA / 100));
  const mix = (x: number, y: number) => Math.round(x * t + y * (1 - t));
  const [r, g, bl] = [mix(rgbA[0], rgbB[0]), mix(rgbA[1], rgbB[1]), mix(rgbA[2], rgbB[2])];
  const hex = (n: number) => n.toString(16).padStart(2, '0');
  return `#${hex(r)}${hex(g)}${hex(bl)}`;
}



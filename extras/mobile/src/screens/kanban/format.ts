export function ago(ms: number | null, now: number): string {
  if (!ms) return '';
  const seconds = Math.max(0, (now - ms) / 1000);
  if (seconds < 60) return 'now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h`;
  if (seconds < 172800) return 'yesterday';
  return `${Math.floor(seconds / 86400)}d`;
}

export function noteAge(ms: number | null, now: number): string {
  return ago(ms, now);
}

/** A note's clock time, as the card sheet shows it ("10:26"). */
export function clockTime(ms: number | null): string {
  if (!ms) return '';
  const date = new Date(ms);
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

export function authorLabel(author: string): string {
  if (author === 'you') return 'You';
  return author || '?';
}

const PROGRAMS = ['claude', 'codex', 'opencode', 'cursor', 'grok', 'antigravity'];

/** The program behind an author such as "Codex t2", or null for a person. */
export function authorProgram(author: string): string | null {
  const word = author.trim().split(/\s+/)[0].toLowerCase();
  return PROGRAMS.includes(word) ? word : null;
}

export function lastSeen(seenAt: number | null, now: number): string {
  if (!seenAt) return 'Last seen unknown';
  const seconds = Math.max(0, (now - seenAt) / 1000);
  if (seconds < 60) return 'Last seen just now';
  if (seconds < 3600) {
    const minutes = Math.floor(seconds / 60);
    return `Last seen ${minutes} minute${minutes === 1 ? '' : 's'} ago`;
  }
  if (seconds < 86400) {
    const hours = Math.floor(seconds / 3600);
    return `Last seen ${hours} hour${hours === 1 ? '' : 's'} ago`;
  }
  if (seconds < 172800) return 'Last seen yesterday';
  const days = Math.floor(seconds / 86400);
  return `Last seen ${days} days ago`;
}

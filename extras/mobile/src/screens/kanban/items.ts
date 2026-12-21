// Wording for a card's checklist, tags and history. No drawing code here,
// so it can be tested with node.

import type { Card, CardSummary, Event, Item, ItemCount, ItemKind } from './types.ts';

export const CHECKLIST_TITLE = 'Checklist';
export const HISTORY_TITLE = 'History';

/** The choices of the add row. A todo has no label on an item row, but its choice needs a name. */
export const ITEM_KIND_CHOICES: readonly { value: ItemKind; label: string }[] = [
  { value: 'todo', label: 'To-do' },
  { value: 'check', label: 'Check' },
  { value: 'human_check', label: 'Your check' },
];

/** The kind's short label above or beside the item text. A todo has none. */
export function itemKindLabel(kind: string): string {
  if (kind === 'check') return 'Check';
  if (kind === 'human_check') return 'Your check';
  return '';
}

const TAG_LABELS: Record<string, string> = {
  needs_verification: 'Needs verification',
  decision: 'Decision',
};

/** The text shown for a server tag. An unknown tag keeps its own text. */
export function tagLabel(tag: string): string {
  return TAG_LABELS[tag] ?? tag;
}

export function tagLabels(tags: readonly string[] | undefined): string[] {
  return (tags ?? []).map(tagLabel);
}

/** Done or skipped count over total for a card's item list. */
export function itemCount(items: readonly Item[]): ItemCount {
  let done = 0;
  for (const item of items) {
    if (item.state === 'done' || item.state === 'skipped') done += 1;
  }
  return { done, total: items.length };
}

/** "2/5": done or skipped items over the total. Null when the card has none. */
export function checklistCount(count: ItemCount | undefined | null): string | null {
  if (!count || !count.total) return null;
  return `${count.done}/${count.total}`;
}

/** "6 events" or "1 event". */
export function eventCountText(count: number): string {
  return `${count} ${count === 1 ? 'event' : 'events'}`;
}

/** Items from a card, or none from a server that doesn't send them. */
export function cardItems(card: Pick<Card, 'items'> | null): Item[] {
  return card && Array.isArray(card.items) ? card.items : [];
}

/** History from a card, or none from a server that doesn't send it. */
export function cardEvents(card: Pick<Card, 'events'> | null): Event[] {
  return card && Array.isArray(card.events) ? card.events : [];
}

/** Tags from a card summary, or none from a server that doesn't send them. */
export function cardTags(card: Pick<CardSummary, 'tags'> | null): string[] {
  return card && Array.isArray(card.tags) ? card.tags : [];
}

/** True when the card has history to show. */
export function hasHistory(card: Pick<Card, 'events'> | null): boolean {
  return cardEvents(card).length > 0;
}

/** Who acted: "You" for the user, the agent text for an agent, empty for null. */
export function whoText(who: string | null | undefined): string {
  if (!who) return '';
  return who === 'user' ? 'You' : who;
}

/**
 * The status line under an item. A done item shows who closed it and its note
 * when it has one. A skipped item shows "Skipped" and its reason when it has
 * one. An open item has none.
 */
export function itemStatusText(item: Pick<Item, 'state' | 'done_by' | 'note'>): string {
  if (item.state === 'skipped') {
    const reason = item.note?.trim() ?? '';
    return reason ? `Skipped: ${reason}` : 'Skipped';
  }
  if (item.state !== 'done') return '';
  const who = whoText(item.done_by);
  const note = item.note?.trim() ?? '';
  if (who && note) return `${who}: ${note}`;
  return who || note;
}

export interface HistoryRow {
  who: string;
  what: string;
}

function detailText(detail: Record<string, unknown> | null, key: string): string {
  if (!detail || typeof detail !== 'object') return '';
  const value = detail[key];
  return typeof value === 'string' ? value : '';
}

/** The action text for one history event. An unknown kind is shown as it is. */
export function eventWhat(event: Pick<Event, 'kind' | 'detail'>): string {
  switch (event.kind) {
    case 'created':
      return 'Created';
    case 'moved': {
      const from = detailText(event.detail, 'from');
      const to = detailText(event.detail, 'to');
      if (from && to) return `Moved from ${from} to ${to}`;
      if (to) return `Moved to ${to}`;
      if (from) return `Moved from ${from}`;
      return 'Moved';
    }
    case 'claimed': {
      const agent = detailText(event.detail, 'agent');
      return agent ? `Claimed by ${agent}` : 'Claimed';
    }
    case 'released': {
      const agent = detailText(event.detail, 'agent');
      return agent ? `Released by ${agent}` : 'Released';
    }
    case 'archived':
      return 'Archived';
    case 'restored':
      return 'Restored';
    case 'item_done': {
      const text = detailText(event.detail, 'text');
      return text ? `Ticked ${text}` : 'Ticked';
    }
    case 'item_skipped': {
      const text = detailText(event.detail, 'text');
      return text ? `Skipped ${text}` : 'Skipped';
    }
    case 'item_reopened': {
      const text = detailText(event.detail, 'text');
      return text ? `Reopened ${text}` : 'Reopened';
    }
    default:
      return event.kind;
  }
}

/** Who did it and what they did, as a history row shows them. */
export function historyRow(event: Pick<Event, 'kind' | 'actor' | 'detail'>): HistoryRow {
  return { who: whoText(event.actor), what: eventWhat(event) };
}

/** The "by ..." part of a history row, empty when the action already names the actor. */
export function historyByline(
  event: Pick<Event, 'kind'>,
  row: Pick<HistoryRow, 'who'>,
): string {
  if (event.kind === 'claimed' || event.kind === 'released') return '';
  return row.who;
}

import type { TagTone } from '../../ui/index';
import {
  PRIORITIES,
  inPriority,
  rankOf,
  readBoard,
  type BoardCard,
  type BoardModel,
} from './graph.ts';
import { tagLabels } from './items.ts';
import type { Board, Card, CardSummary, Link, LinkKind, Priority } from './types.ts';

export const PRIORITY_NAMES = ['Urgent', 'High', 'Normal', 'Low', 'No priority'] as const;

export const PRIORITY_TONES: Record<Priority, TagTone> = {
  urgent: 'urgent',
  high: 'high',
  normal: 'default',
  low: 'default',
};

export const PRIORITY_SECTION_COLORS: Record<number, string> = {
  0: '#fda4af',
  1: '#fcd34d',
};

export function priorityName(rank: number): string {
  return PRIORITY_NAMES[rank] ?? PRIORITY_NAMES[PRIORITY_NAMES.length - 1];
}

export function priorityLabel(priority: Priority | null): string {
  if (!priority) return 'No priority';
  const at = PRIORITIES.indexOf(priority);
  return priorityName(at < 0 ? PRIORITIES.length : at);
}

export function priorityRank(priority: Priority | null): number {
  return rankOf({ priority });
}

export function priorityValue(rank: number): Priority | null {
  const value = PRIORITIES[rank];
  return value === 'urgent' || value === 'high' || value === 'normal' || value === 'low'
    ? value
    : null;
}

export function priorityTone(priority: Priority | null): TagTone {
  return priority ? PRIORITY_TONES[priority] : 'default';
}

export function waitingText(waiting: readonly string[]): string | null {
  if (!waiting.length) return null;
  const names = waiting.length > 2 ? `${waiting.length} cards` : waiting.join(' and ');
  return `After ${names}`;
}

export function afterLabel(model: BoardModel, cardId: string): string | null {
  return waitingText(model.waiting.get(cardId) ?? []);
}

export function cardModel(board: Board): BoardModel {
  return readBoard(board);
}

/** The board's display order: most important priority first, then board order. */
export function cardsByPriority(cards: readonly CardSummary[]): CardSummary[] {
  return cards
    .map((card, index) => ({ card, index }))
    .sort((a, b) => rankOf(a.card) - rankOf(b.card) || a.index - b.index)
    .map(({ card }) => card);
}

/** The same rule as the desktop: title, card number, agent title and tag labels. */
export function cardMatches(
  card: Pick<CardSummary, 'title' | 'id'> & Pick<Partial<CardSummary>, 'tags'>,
  query: string,
  agentTitle: string | null,
): boolean {
  const words = query.trim().toLowerCase();
  if (!words) return true;
  const tags = tagLabels(card.tags).join(' ');
  return `${card.title} ${card.id} ${agentTitle ?? ''} ${tags}`.toLowerCase().includes(words);
}

/** The unfinished cards this card waits on. */
export function waitingOn(model: BoardModel, cardId: string): string[] {
  return model.waiting.get(cardId) ?? [];
}

/** The unfinished cards that wait on this card. */
export function holdsUp(model: BoardModel, cardId: string): string[] {
  return model.cards
    .filter((card) => (model.waiting.get(card.id) ?? []).includes(cardId))
    .map((card) => card.id);
}

export interface PrioritySection {
  rank: number;
  label: string;
  cards: BoardCard[];
}

export function prioritySections(model: BoardModel): PrioritySection[] {
  const sections: PrioritySection[] = [];
  for (let rank = 0; rank <= PRIORITIES.length; rank += 1) {
    const cards = inPriority(model, rank);
    if (cards.length) sections.push({ rank, label: priorityName(rank), cards });
  }
  return sections;
}

export function isFirstWork(model: BoardModel, cardId: string): boolean {
  return (model.waiting.get(cardId) ?? []).length === 0;
}

export function columnOfCard(board: Board, columnId: number): string {
  return board.columns.find((column) => column.id === columnId)?.name ?? '';
}

export function findCardTitle(board: Board, id: string): string {
  for (const column of board.columns) {
    const found = column.cards.find((card) => card.id === id);
    if (found) return found.title;
  }
  return board.archived?.find((card) => card.id === id)?.title ?? '';
}

export const LINK_KINDS: readonly LinkKind[] = [
  {
    key: 'needs',
    kind: 'needs',
    label: 'Needs',
    mine: (link, id) => link.kind === 'needs' && link.from === id,
    make: (id, other) => ({ kind: 'needs', from: id, to: other }),
  },
  {
    key: 'needed',
    kind: 'needs',
    label: 'Needed by',
    mine: (link, id) => link.kind === 'needs' && link.to === id,
    make: (id, other) => ({ kind: 'needs', from: other, to: id }),
  },
  {
    key: 'with',
    kind: 'with',
    label: 'Goes with',
    mine: (link) => link.kind === 'with',
    make: (id, other) => ({ kind: 'with', from: id, to: other }),
  },
];

export function linksOfKind(card: Pick<Card, 'id' | 'links'>, way: LinkKind): Link[] {
  return card.links.filter((link) => way.mine(link, card.id));
}

export function otherEnd(link: Link, cardId: string): string {
  return link.from === cardId ? link.to : link.from;
}

export function linkTargets(card: Pick<Card, 'id' | 'links'>, way: LinkKind): string[] {
  return linksOfKind(card, way).map((link) => otherEnd(link, card.id));
}

export function needsTag(card: Pick<Card, 'id' | 'links'>): string | null {
  return waitingText(linkTargets(card, LINK_KINDS[0]));
}

const FOUND = 6;

export function linkChoices(
  board: Board | null,
  card: Pick<Card, 'id' | 'links'>,
  query: string,
): CardSummary[] {
  if (!board) return [];
  const taken = new Set<string>([
    card.id,
    ...card.links.flatMap((link) => [link.from, link.to]),
  ]);
  const words = query.trim().toLowerCase();
  const out: CardSummary[] = [];
  for (const column of board.columns) {
    if (column.done) continue;
    for (const candidate of column.cards) {
      if (taken.has(candidate.id)) continue;
      const haystack = `${candidate.id} ${candidate.title}`.toLowerCase();
      if (words && !haystack.includes(words)) continue;
      out.push(candidate);
      if (out.length >= FOUND) return out;
    }
  }
  return out;
}

export function boardCards(board: Board): CardSummary[] {
  return board.columns.flatMap((column) => column.cards);
}

export function projectDeleteNote(cardCount: number): string {
  const cards =
    cardCount === 1 ? '1 card and its' : `${cardCount} cards and their`;
  return `Its ${cards} notes are deleted too. This can't be undone.`;
}

export function cardDeleteNote(): string {
  return "Its notes are deleted too. This can't be undone.";
}

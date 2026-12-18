// Rules for features on the phone's board: their order, their wording and the filter.
// No drawing here, so it can be tested with node.

import type { Board, CardSummary, Feature, FeatureState } from './types.ts';

const DAY = 86400000;

/** The mock's order: needs a look (nothing left, stale), then active, then no cards yet. */
const RANK: Record<FeatureState, number> = { nothing_left: 0, stale: 1, active: 2, no_cards: 3 };

export interface FeatureSection {
  key: 'look' | 'active' | 'none';
  title: string;
  features: Feature[];
}

/** The board's unarchived features, or none from a server that doesn't have them. */
export function boardFeatures(board: Board | null): Feature[] {
  return board?.features ?? [];
}

/** True when the machine's kanban server knows about features. */
export function hasFeatures(board: Board | null): boolean {
  return Array.isArray(board?.features);
}

/** Every feature in the mock's order, keeping the server's order inside a state. */
export function orderedFeatures(features: readonly Feature[]): Feature[] {
  return features
    .map((feature, index) => ({ feature, index }))
    .sort((a, b) => RANK[a.feature.state] - RANK[b.feature.state] || a.index - b.index)
    .map((item) => item.feature);
}

export function needsLook(feature: Feature): boolean {
  return feature.state === 'nothing_left' || feature.state === 'stale';
}

export function needsLookCount(features: readonly Feature[]): number {
  return features.filter(needsLook).length;
}

/** The Features list's groups, leaving out empty ones. */
export function featureSections(features: readonly Feature[]): FeatureSection[] {
  const ordered = orderedFeatures(features);
  const sections: FeatureSection[] = [
    { key: 'look', title: 'Needs a look', features: ordered.filter(needsLook) },
    { key: 'active', title: 'Active', features: ordered.filter((f) => f.state === 'active') },
    { key: 'none', title: 'No cards yet', features: ordered.filter((f) => f.state === 'no_cards') },
  ];
  return sections.filter((section) => section.features.length > 0);
}

function plural(n: number, word: string): string {
  return n === 1 ? `1 ${word}` : `${n} ${word}s`;
}

/** Whole days since the feature's last activity. */
export function daysQuiet(feature: Feature, now: number): number {
  if (!feature.last_activity) return 0;
  return Math.max(0, Math.floor((now - feature.last_activity) / DAY));
}

/** One wording for a feature's state on both screens. */
export function stateText(feature: Feature, now: number): string {
  switch (feature.state) {
    case 'no_cards':
      return 'No cards yet';
    case 'nothing_left':
      return 'Nothing left';
    case 'stale':
      return `No activity for ${plural(daysQuiet(feature, now), 'day')}`;
    default:
      return `${feature.open} open`;
  }
}

/** A time written out, as in "18 hours ago". */
export function timeAgo(ms: number, now: number): string {
  const seconds = Math.max(0, (now - ms) / 1000);
  if (seconds < 60) return 'just now';
  if (seconds < 3600) return `${plural(Math.floor(seconds / 60), 'minute')} ago`;
  if (seconds < 86400) return `${plural(Math.floor(seconds / 3600), 'hour')} ago`;
  if (seconds < 172800) return 'yesterday';
  return `${Math.floor(seconds / 86400)} days ago`;
}

/** The line under the state. Stale already says it, and a feature without cards has none. */
export function lastActivityText(feature: Feature, now: number): string {
  if (feature.state === 'stale' || feature.state === 'no_cards' || !feature.last_activity) return '';
  return `Last activity ${timeAgo(feature.last_activity, now)}`;
}

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

/** "Archived today" or "Archived on 18 December", with its cards when it has any. */
export function archivedText(feature: Feature, now: number): string {
  // Archiving sets updated_at, and an archived feature can't change otherwise.
  const at = new Date(feature.updated_at);
  const today = new Date(now);
  const sameDay =
    at.getFullYear() === today.getFullYear() &&
    at.getMonth() === today.getMonth() &&
    at.getDate() === today.getDate();
  const when = sameDay ? 'Archived today' : `Archived on ${at.getDate()} ${MONTHS[at.getMonth()]}`;
  return feature.cards.length ? `${when}, ${plural(feature.cards.length, 'card')}` : when;
}

export function featureCountText(n: number): string {
  return plural(n, 'feature');
}

/** A card's features as records, in the list's order. Unknown slugs are left out. */
export function featuresOfCard(
  card: Pick<CardSummary, 'features'>,
  features: readonly Feature[],
): Feature[] {
  const slugs = new Set(card.features ?? []);
  return orderedFeatures(features).filter((feature) => slugs.has(feature.slug));
}

/** The card's new list after ticking or unticking one feature. */
export function toggleFeature(current: readonly string[], slug: string): string[] {
  return current.includes(slug) ? current.filter((item) => item !== slug) : [...current, slug];
}

/** Columns showing only the cards of the picked feature, or all of them with none picked. */
export function filterColumns<C extends { cards: CardSummary[] }>(
  columns: readonly C[],
  feature: Feature | null,
): C[] {
  if (!feature) return [...columns];
  const ids = new Set(feature.cards);
  return columns.map((column) => ({ ...column, cards: column.cards.filter((card) => ids.has(card.id)) }));
}

/** How many of the feature's cards sit in each column, for the feature's sheet. */
export function columnCounts(
  board: Board,
  feature: Feature,
): { id: number; name: string; count: number }[] {
  const ids = new Set(feature.cards);
  return board.columns.map((column) => ({
    id: column.id,
    name: column.name,
    count: column.cards.filter((card) => ids.has(card.id)).length,
  }));
}

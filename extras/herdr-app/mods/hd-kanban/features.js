// Features on the board: their order in the Features list, the words for
// their state, and which cards show while the board is filtered to one.
// Nothing is drawn here. Tested by extras/herdr-app/mods/hd-kanban/test/features.test.mjs.
// The server works out each feature's state (docs/contracts/kanban.md).

const DAY = 86400000;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July",
  "August", "September", "October", "November", "December"];

// The list's order: the ones that need a look first, features without cards last.
const RANK = { nothing_left: 0, stale: 1, active: 2, no_cards: 3 };
const rankOf = (feature) => RANK[feature.state] ?? RANK.active;

// The features in the list's order. Ties keep the server's order.
export function orderFeatures(features) {
  return (features ?? []).map((feature, at) => [feature, at])
    .sort((a, b) => rankOf(a[0]) - rankOf(b[0]) || a[1] - b[1])
    .map(([feature]) => feature);
}

export const needsLook = (feature) => feature.state === "nothing_left" || feature.state === "stale";
export const lookCount = (features) => (features ?? []).filter(needsLook).length;

// The list's sections, leaving out empty ones.
export function featureGroups(features) {
  const all = orderFeatures(features);
  return [
    { title: "Needs a look", features: all.filter(needsLook) },
    { title: "Active", features: all.filter((f) => f.state === "active") },
    { title: "No cards yet", features: all.filter((f) => f.state === "no_cards") },
  ].filter((group) => group.features.length);
}

const days = (ms, now) => Math.max(0, Math.floor((now - ms) / DAY));

// One wording for a feature's state.
export function stateText(feature, now = Date.now()) {
  if (feature.state === "no_cards") return "No cards yet";
  if (feature.state === "nothing_left") return "Nothing left";
  if (feature.state === "stale") {
    const n = days(feature.last_activity, now);
    return `No activity for ${n} ${n === 1 ? "day" : "days"}`;
  }
  return `${feature.open ?? 0} open`;
}

export function ago(ms, now = Date.now()) {
  const minutes = Math.floor(Math.max(0, now - ms) / 60000);
  const say = (n, word) => `${n} ${word}${n === 1 ? "" : "s"} ago`;
  if (minutes < 1) return "just now";
  if (minutes < 60) return say(minutes, "minute");
  if (minutes < 1440) return say(Math.floor(minutes / 60), "hour");
  return say(Math.floor(minutes / 1440), "day");
}

// The line under the state. Empty without cards, and when stale already says it.
export function lastLine(feature, now = Date.now()) {
  if (feature.last_activity == null || feature.state === "stale" || feature.state === "no_cards") return "";
  return `Last activity ${ago(feature.last_activity, now)}`;
}

export const cardsWord = (n) => (n === 1 ? "1 card" : `${n} cards`);

// The line under an archived feature. Archiving sets updated_at, so that is
// when it was archived unless it was renamed afterwards.
export function archivedLine(feature, now = Date.now()) {
  const at = new Date(feature.updated_at);
  const today = new Date(now).toDateString() === at.toDateString();
  const when = today ? "Archived today" : `Archived on ${at.getDate()} ${MONTHS[at.getMonth()]}`;
  const count = feature.cards?.length ?? 0;
  return [feature.slug, when, ...(count ? [cardsWord(count)] : [])].join(" · ");
}

// The archive confirm's note.
export function archiveNote(feature) {
  const count = feature.cards?.length ?? 0;
  const open = feature.open ?? 0;
  const stay = count ? `Its ${cardsWord(count)} stay where they are${open ? `, ${open} of them still open` : ""}. ` : "";
  return `It leaves the board, the counts and the card pickers. ${stay}You can restore it from Archived.`;
}

// A card's features, in the list's order. Slugs the board doesn't list are left out.
export function featuresOfCard(card, features) {
  const slugs = new Set(card?.features ?? []);
  return orderFeatures(features).filter((f) => slugs.has(f.slug));
}

// Whether a card shows while the board is filtered to `slug`. No slug shows every card.
export const inFeature = (slug) => (card) => !slug || (card.features ?? []).includes(slug);

// The board with only the cards of `slug`, for the views that read the whole board.
export function filterBoard(board, slug) {
  if (!slug || !board) return board;
  const keep = inFeature(slug);
  return { ...board, columns: board.columns.map((col) => ({ ...col, cards: col.cards.filter(keep) })) };
}

// Where a card dropped into a filtered column lands among all its cards.
// `index` counts the shown cards other than the dragged one; the answer counts
// every card other than the dragged one, which is the position the server takes.
// The card goes just before the shown card it was dropped on, or just after the
// last shown card.
export function dropPosition(cards, keep, draggedId, index) {
  const others = cards.filter((c) => c.id !== draggedId);
  const shown = others.filter(keep);
  if (index < shown.length) return others.indexOf(shown[index]);
  if (!shown.length) return others.length;
  return others.indexOf(shown[shown.length - 1]) + 1;
}

// A card's new list of slugs with `slug` added or taken out.
export function toggleSlug(slugs, slug) {
  const list = slugs ?? [];
  return list.includes(slug) ? list.filter((s) => s !== slug) : [...list, slug];
}

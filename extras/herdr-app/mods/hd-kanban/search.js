// Kanban search: which cards match a query and how they group by column.
// Nothing is drawn here. Tested by extras/herdr-app/mods/hd-kanban/test/search.test.mjs.

import { tagLabel } from "./items.js";

// The same rule as the phone: a case-insensitive substring of the card's
// title, its number, the title of the agent holding it or one of its tag
// labels. An empty query matches every card.
export function matchesCard(card, agentTitle, query) {
  const q = String(query ?? "").trim().toLowerCase();
  if (!q) return true;
  const tags = (card?.tags ?? []).map(tagLabel);
  return [card?.title, card?.id, agentTitle ?? "", ...tags]
    .some((text) => String(text ?? "").toLowerCase().includes(q));
}

// The matching cards grouped by the board's columns in its order. Columns
// with no matches are left out. `agentTitleOf(card)` gives the holding agent's
// title, or "" when it has none. An empty query has no result groups.
export function searchBoard(columns, query, agentTitleOf = () => "") {
  if (!String(query ?? "").trim()) return [];
  const groups = [];
  for (const column of columns ?? []) {
    const cards = (column.cards ?? []).filter((card) => matchesCard(card, agentTitleOf(card), query));
    if (cards.length) groups.push({ column, cards });
  }
  return groups;
}

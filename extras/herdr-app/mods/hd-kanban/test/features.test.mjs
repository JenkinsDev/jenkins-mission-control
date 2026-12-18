import test from "node:test";
import assert from "node:assert/strict";
import {
  orderFeatures, featureGroups, lookCount, stateText, ago, lastLine, archivedLine, archiveNote,
  featuresOfCard, inFeature, filterBoard, dropPosition, toggleSlug,
} from "../features.js";

const DAY = 86400000;
const NOW = new Date(2026, 11, 18, 12, 0).getTime();
const feature = (slug, state, extra = {}) => ({ id: slug, slug, title: slug, state, cards: [], open: 0, last_activity: null, ...extra });

test("orderFeatures puts nothing left, stale, active, then no cards, keeping the server's order within each", () => {
  const list = [
    feature("a-none", "no_cards"), feature("b-active", "active"), feature("c-left", "nothing_left"),
    feature("d-stale", "stale"), feature("e-active", "active"), feature("f-left", "nothing_left"),
  ];
  assert.deepEqual(orderFeatures(list).map((f) => f.slug), ["c-left", "f-left", "d-stale", "b-active", "e-active", "a-none"]);
  assert.deepEqual(orderFeatures(undefined), []);
});

test("featureGroups makes Needs a look, Active and No cards yet, leaving out empty ones", () => {
  const groups = featureGroups([feature("a", "active"), feature("b", "stale"), feature("c", "nothing_left")]);
  assert.deepEqual(groups.map((g) => [g.title, g.features.map((f) => f.slug)]), [
    ["Needs a look", ["c", "b"]],
    ["Active", ["a"]],
  ]);
  assert.equal(lookCount([feature("a", "active"), feature("b", "stale"), feature("c", "nothing_left")]), 2);
  assert.equal(lookCount(undefined), 0);
});

test("stateText words each state", () => {
  assert.equal(stateText(feature("a", "no_cards"), NOW), "No cards yet");
  assert.equal(stateText(feature("a", "nothing_left"), NOW), "Nothing left");
  assert.equal(stateText(feature("a", "active", { open: 3 }), NOW), "3 open");
  assert.equal(stateText(feature("a", "stale", { last_activity: NOW - 9 * DAY - 5000 }), NOW), "No activity for 9 days");
  assert.equal(stateText(feature("a", "stale", { last_activity: NOW - DAY }), NOW), "No activity for 1 day");
});

test("ago and lastLine", () => {
  assert.equal(ago(NOW - 20000, NOW), "just now");
  assert.equal(ago(NOW - 60000, NOW), "1 minute ago");
  assert.equal(ago(NOW - 13 * 60000, NOW), "13 minutes ago");
  assert.equal(ago(NOW - 18 * 3600000, NOW), "18 hours ago");
  assert.equal(ago(NOW - 2 * DAY, NOW), "2 days ago");
  assert.equal(lastLine(feature("a", "active", { last_activity: NOW - 3600000 }), NOW), "Last activity 1 hour ago");
  assert.equal(lastLine(feature("a", "nothing_left", { last_activity: NOW - 60000 }), NOW), "Last activity 1 minute ago");
  assert.equal(lastLine(feature("a", "stale", { last_activity: NOW - 9 * DAY }), NOW), "");
  assert.equal(lastLine(feature("a", "no_cards"), NOW), "");
});

test("archivedLine says when it was archived and how many cards it has", () => {
  const today = feature("old-one", "active", { archived: true, updated_at: NOW - 3600000, cards: ["MC-1", "MC-2"] });
  assert.equal(archivedLine(today, NOW), "old-one · Archived today · 2 cards");
  const before = feature("how-i-work", "no_cards", { archived: true, updated_at: new Date(2026, 11, 3, 9).getTime() });
  assert.equal(archivedLine(before, NOW), "how-i-work · Archived on 3 December");
});

test("archiveNote counts the cards and the open ones", () => {
  assert.equal(archiveNote(feature("a", "active", { cards: ["MC-1", "MC-2", "MC-3"], open: 1 })),
    "It leaves the board, the counts and the card pickers. Its 3 cards stay where they are, 1 of them still open. You can restore it from Archived.");
  assert.equal(archiveNote(feature("a", "nothing_left", { cards: ["MC-1"] })),
    "It leaves the board, the counts and the card pickers. Its 1 card stay where they are. You can restore it from Archived.");
  assert.equal(archiveNote(feature("a", "no_cards")), "It leaves the board, the counts and the card pickers. You can restore it from Archived.");
});

test("featuresOfCard gives the card's features in the list's order and skips unknown slugs", () => {
  const list = [feature("a", "active"), feature("b", "nothing_left"), feature("c", "no_cards")];
  assert.deepEqual(featuresOfCard({ features: ["a", "b", "gone"] }, list).map((f) => f.slug), ["b", "a"]);
  assert.deepEqual(featuresOfCard({}, list), []);
});

test("inFeature and filterBoard keep only the cards of a feature", () => {
  const board = {
    rev: 4,
    columns: [
      { id: 1, cards: [{ id: "MC-1", features: ["a"] }, { id: "MC-2", features: [] }, { id: "MC-3" }] },
      { id: 2, cards: [{ id: "MC-4", features: ["b", "a"] }] },
    ],
  };
  assert.equal(inFeature(null)({ id: "MC-2" }), true);
  assert.equal(inFeature("a")({ id: "MC-3" }), false);
  const shown = filterBoard(board, "a");
  assert.deepEqual(shown.columns.map((c) => c.cards.map((x) => x.id)), [["MC-1"], ["MC-4"]]);
  assert.equal(shown.rev, 4);
  assert.equal(board.columns[0].cards.length, 3, "the board itself is left alone");
  assert.equal(filterBoard(board, null), board);
});

test("dropPosition maps a slot among the shown cards to a position among all cards", () => {
  const cards = ["A", "x1", "B", "x2", "C", "x3"].map((id) => ({ id }));
  const keep = (c) => !c.id.startsWith("x");
  assert.equal(dropPosition(cards, keep, "Z", 0), 0, "before A");
  assert.equal(dropPosition(cards, keep, "Z", 1), 2, "before B");
  assert.equal(dropPosition(cards, keep, "Z", 3), 5, "after C, before x3");
  assert.equal(dropPosition(cards, keep, "B", 1), 3, "B left out: before C");
  assert.equal(dropPosition(cards, keep, "B", 2), 4, "B left out: after C");
  assert.equal(dropPosition([{ id: "x1" }, { id: "x2" }], keep, "Z", 0), 2, "no shown cards: the end");
  assert.equal(dropPosition(cards, () => true, "B", 3), 3, "without a filter the index is the position");
});

test("toggleSlug adds or removes a slug", () => {
  assert.deepEqual(toggleSlug(["a", "b"], "a"), ["b"]);
  assert.deepEqual(toggleSlug(["a"], "c"), ["a", "c"]);
  assert.deepEqual(toggleSlug(undefined, "c"), ["c"]);
});

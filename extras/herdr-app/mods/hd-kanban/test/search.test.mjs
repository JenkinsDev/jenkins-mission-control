import test from "node:test";
import assert from "node:assert/strict";
import { matchesCard, searchBoard } from "../search.js";

const card = (id, title, agent = null) => ({ id, title, agent, column_id: id, position: 0 });

test("matchesCard matches title, card number or agent title without case", () => {
  const c = card("VO-17", "Test whether combining signals adds net value", "t8t");
  const holder = "Vo-baseline research-baseline restart";
  assert.equal(matchesCard(c, holder, "COMBINING"), true);
  assert.equal(matchesCard(c, holder, "vo-17"), true);
  assert.equal(matchesCard(c, holder, "baseline restart"), true);
  assert.equal(matchesCard(c, holder, "  signal  "), true);
  assert.equal(matchesCard(c, holder, "signal decay"), false);
});

test("matchesCard does not match across fields", () => {
  const c = card("VO-17", "First title", "t8t");
  assert.equal(matchesCard(c, "Second title", "title second"), false);
  assert.equal(matchesCard(c, "", "title second"), false);
});

test("matchesCard matches tag labels, including cards without tags", () => {
  const tagged = { id: "MC-1", title: "Untitled", tags: ["needs_verification", "decision"] };
  const plain = { id: "MC-2", title: "Untitled" };
  assert.equal(matchesCard(tagged, "", "needs verification"), true);
  assert.equal(matchesCard(tagged, "", "NEEDS VERIFICATION"), true);
  assert.equal(matchesCard(tagged, "", "decision"), true);
  assert.equal(matchesCard(tagged, "", "verification"), true);
  assert.equal(matchesCard(plain, "", "decision"), false);
  assert.equal(matchesCard(plain, "", "needs verification"), false);
});

test("matchesCard treats an empty query as matching every card", () => {
  const c = card("VO-17", "Title", "t8t");
  assert.equal(matchesCard(c, "", ""), true);
  assert.equal(matchesCard(c, "Agent", "   "), true);
  assert.equal(matchesCard(c, "Agent", null), true);
});

test("searchBoard groups matches by the board's column order and skips columns without matches", () => {
  const columns = [
    { id: "todo", name: "To do", cards: [card("VO-17", "Add signals", "t8t"), card("VO-18", "Measure decay", "t8r")] },
    { id: "prog", name: "In progress", cards: [card("VO-4", "Costs", "t8r")] },
    { id: "done", name: "Done", cards: [card("VO-26", "Report", "t8t")] },
  ];
  const titles = { t8t: "Research lead", t8r: "Execution lead" };
  const groups = searchBoard(columns, "research LEAD", (c) => titles[c.agent] ?? "");
  assert.deepEqual(groups.map((g) => g.column.id), ["todo", "done"]);
  assert.deepEqual(groups[0].cards.map((c) => c.id), ["VO-17"]);
  assert.deepEqual(groups[1].cards.map((c) => c.id), ["VO-26"]);
});

test("searchBoard returns no groups for an empty query or no match", () => {
  const columns = [{ id: "todo", name: "To do", cards: [card("VO-17", "Add signals", "t8t")] }];
  assert.deepEqual(searchBoard(columns, "", () => "Agent"), []);
  assert.deepEqual(searchBoard(columns, "   ", () => "Agent"), []);
  assert.deepEqual(searchBoard(columns, "missing", () => "Agent"), []);
});

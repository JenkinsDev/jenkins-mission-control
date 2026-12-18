import test from "node:test";
import assert from "node:assert/strict";
import {
  ageText,
  answerMessage,
  decisionsLine,
  nextSelection,
  pickedText,
  groupCallouts,
  hasOpenDecision,
  replyMessage,
} from "../callouts.js";

const callout = (id, kind, agent, created_at, extra = {}) => ({
  id, kind, agent, created_at, title: `Title ${id}`, body: "", card: null,
  read_at: null, closed_at: null, answer: null, ...extra,
});

test("groupCallouts groups by live lead, decisions first then oldest first, with closed agents apart", () => {
  const input = [
    callout(1, "note", "t1", 100),
    callout(2, "decision", "t1", 300),
    callout(3, "note", "t1", 200),
    callout(4, "decision", "t1", 100),
    callout(5, "decision", "gone", 400),
    callout(6, "note", "gone", 100),
    callout(7, "decision", "gone", 200),
    callout(8, "note", "t2", 50),
  ];
  const grouped = groupCallouts(input, ["t1", "t2", "empty"]);
  assert.deepEqual(grouped.byAgent.get("t1").map((c) => c.id), [4, 2, 1, 3]);
  assert.deepEqual(grouped.byAgent.get("t2").map((c) => c.id), [8]);
  assert.deepEqual(grouped.byAgent.get("empty"), []);
  assert.deepEqual(grouped.closed.map((c) => c.id), [7, 5, 6]);
  // The input list is left as it was given.
  assert.deepEqual(input.map((c) => c.id), [1, 2, 3, 4, 5, 6, 7, 8]);
});

test("groupCallouts handles an empty list and no live addresses", () => {
  const empty = groupCallouts([], ["t1"]);
  assert.deepEqual(empty.byAgent.get("t1"), []);
  assert.deepEqual(empty.closed, []);
  const none = groupCallouts([callout(1, "note", "t9", 10)], []);
  assert.deepEqual(none.closed.map((c) => c.id), [1]);
  assert.equal(none.byAgent.size, 0);
});

test("hasOpenDecision only counts decisions that are not closed", () => {
  assert.equal(hasOpenDecision([]), false);
  assert.equal(hasOpenDecision([callout(1, "note", "t1", 10)]), false);
  assert.equal(hasOpenDecision([callout(1, "decision", "t1", 10)]), true);
  assert.equal(hasOpenDecision([callout(1, "decision", "t1", 10, { closed_at: 20 })]), false);
  assert.equal(hasOpenDecision([
    callout(1, "note", "t1", 10),
    callout(2, "decision", "t1", 20, { closed_at: 30 }),
  ]), false);
  assert.equal(hasOpenDecision([
    callout(1, "note", "t1", 10),
    callout(2, "decision", "t1", 20),
  ]), true);
});

test("decisionsLine says one or several decisions and nothing for none", () => {
  assert.equal(decisionsLine(1), "1 decision is waiting for you");
  assert.equal(decisionsLine(2), "2 decisions are waiting for you");
  assert.equal(decisionsLine(3), "3 decisions are waiting for you");
  assert.equal(decisionsLine(0), "");
  assert.equal(decisionsLine(-1), "");
  assert.equal(decisionsLine([
    callout(1, "decision", "t1", 10),
    callout(2, "decision", "t1", 20),
    callout(3, "note", "t1", 30),
    callout(4, "decision", "t1", 40, { closed_at: 50 }),
  ]), "2 decisions are waiting for you");
});

test("ageText writes ages in words", () => {
  const now = 1_700_000_000_000;
  const ago = (ms) => ageText(now - ms, now);
  assert.equal(ago(0), "just now");
  assert.equal(ago(30_000), "just now");
  assert.equal(ago(59_000), "just now");
  assert.equal(ago(-5000), "just now");
  assert.equal(ago(60_000), "1 min ago");
  assert.equal(ago(6 * 60_000), "6 min ago");
  assert.equal(ago(59 * 60_000), "59 min ago");
  assert.equal(ago(3600_000), "1 hour ago");
  assert.equal(ago(2 * 3600_000), "2 hours ago");
  assert.equal(ago(23 * 3600_000 + 59 * 60_000), "23 hours ago");
  assert.equal(ago(86400_000), "1 day ago");
  assert.equal(ago(3 * 86400_000), "3 days ago");
  assert.equal(ageText(0, now), "just now");
});

test("answer and reply messages quote the callout number and title", () => {
  const decision = { id: 5, title: "Push the two local commits?" };
  assert.equal(
    answerMessage(decision, "Push main."),
    'Answer to your decision #5 "Push the two local commits?": Push main.',
  );
  const note = { id: 7, title: "Two things I changed" };
  assert.equal(
    replyMessage(note, "Keep both."),
    'About your note #7 "Two things I changed": Keep both.',
  );
});

test("pickedText joins the chosen options in the decision's order", () => {
  const c = { id: 7, options: ["Cheese", "Ham", "Olives"], multiple: true };
  assert.equal(pickedText(c, { id: 7, indexes: [2, 0] }), "Cheese, Olives");
  assert.equal(pickedText(c, { id: 7, indexes: [1] }), "Ham");
  assert.equal(pickedText(c, { id: 7, indexes: [] }), null);
  assert.equal(pickedText(c, { id: 8, indexes: [0] }), null);
  assert.equal(pickedText(c, null), null);
  assert.equal(pickedText({ id: 7, options: null }, { id: 7, indexes: [0] }), null);
});

test("nextSelection toggles on a multi-select decision and replaces otherwise", () => {
  const multi = { id: 7, options: ["Cheese", "Ham", "Olives"], multiple: true };
  let sel = nextSelection(multi, null, 0);
  sel = nextSelection(multi, sel, 2);
  assert.deepEqual(sel, { id: 7, indexes: [0, 2] });
  assert.equal(pickedText(multi, sel), "Cheese, Olives");
  sel = nextSelection(multi, sel, 0);
  assert.deepEqual(sel, { id: 7, indexes: [2] });
  assert.equal(nextSelection(multi, sel, 2), null);
  assert.deepEqual(nextSelection(multi, { id: 8, indexes: [1] }, 0), { id: 7, indexes: [0] });

  const single = { id: 9, options: ["Red", "Blue"], multiple: false };
  assert.deepEqual(nextSelection(single, { id: 9, indexes: [0] }, 1), { id: 9, indexes: [1] });
});

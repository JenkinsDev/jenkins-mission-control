import test from "node:test";
import assert from "node:assert/strict";
import {
  KIND_CHOICES, kindLabel, tagLabel, countText, actorText, itemStatus, historyRow,
} from "../items.js";

const item = (state, extra = {}) => ({ id: 1, position: 0, kind: "todo", text: "Ship it", state, note: null, done_by: null, done_at: null, ...extra });
const event = (kind, extra = {}) => ({ id: 1, kind, actor: "user", detail: null, created_at: 0, ...extra });

test("kindLabel names checks and your checks and leaves a todo unlabelled", () => {
  assert.equal(kindLabel("todo"), "");
  assert.equal(kindLabel("check"), "Check");
  assert.equal(kindLabel("human_check"), "Your check");
  assert.equal(kindLabel(undefined), "");
  assert.deepEqual(KIND_CHOICES.map((c) => c.label), ["To-do", "Check", "Your check"]);
});

test("tagLabel names the two tags", () => {
  assert.equal(tagLabel("needs_verification"), "Needs verification");
  assert.equal(tagLabel("decision"), "Decision");
  assert.equal(tagLabel(undefined), "");
});

test("countText counts done and skipped items against the total", () => {
  const items = [item("done"), item("skipped"), item("open"), item("done"), item("open")];
  assert.equal(countText(items), "3/5");
  assert.equal(countText([item("open")]), "0/1");
  assert.equal(countText([]), "");
  assert.equal(countText(undefined), "");
  assert.equal(countText({ done: 2, total: 5 }), "2/5");
  assert.equal(countText({ done: 0, total: 0 }), "");
  assert.equal(countText(null), "");
});

test("actorText says You for the user, the agent otherwise, and nothing for none", () => {
  assert.equal(actorText("user"), "You");
  assert.equal(actorText("t9"), "t9");
  assert.equal(actorText(null), "");
  assert.equal(actorText(undefined), "");
});

test("itemStatus shows who closed a done item and its note", () => {
  assert.equal(itemStatus(item("open")), "");
  assert.equal(itemStatus(item("done", { done_by: "user" })), "You");
  assert.equal(itemStatus(item("done", { done_by: "t9", note: "node --test passed" })), "t9: node --test passed");
  assert.equal(itemStatus(item("done", { done_by: "user", note: "Looks right" })), "You: Looks right");
  assert.equal(itemStatus(item("done", { done_by: "user", note: null })), "You");
  assert.equal(itemStatus(item("done", { done_by: null, note: "Checked" })), "Checked");
});

test("itemStatus shows Skipped for a skipped item and its reason", () => {
  assert.equal(itemStatus(item("skipped", { done_by: "user" })), "Skipped");
  assert.equal(itemStatus(item("skipped", { done_by: "t9", note: "No changelog yet" })), "Skipped: No changelog yet");
  assert.equal(itemStatus(undefined), "");
});

test("historyRow words every event kind with its actor", () => {
  assert.deepEqual(historyRow(event("created")), { who: "You", what: "Created" });
  assert.deepEqual(historyRow(event("moved", { detail: { from: "To do", to: "Done" } })),
    { who: "You", what: "Moved from To do to Done" });
  assert.deepEqual(historyRow(event("claimed", { actor: "t9", detail: { agent: "t9" } })),
    { who: "t9", what: "Claimed by t9" });
  assert.deepEqual(historyRow(event("released", { actor: "t9", detail: { agent: "t9" } })),
    { who: "t9", what: "Released by t9" });
  assert.deepEqual(historyRow(event("archived", { actor: null })), { who: "", what: "Archived" });
  assert.deepEqual(historyRow(event("restored", { actor: "user" })), { who: "You", what: "Restored" });
  assert.deepEqual(historyRow(event("item_done", { actor: "t9", detail: { item: 41, text: "Add the routes" } })),
    { who: "t9", what: "Ticked Add the routes" });
  assert.deepEqual(historyRow(event("item_skipped", { actor: "user", detail: { item: 41, text: "Update docs" } })),
    { who: "You", what: "Skipped Update docs" });
  assert.deepEqual(historyRow(event("item_reopened", { actor: "t9", detail: { item: 41, text: "Call each route" } })),
    { who: "t9", what: "Reopened Call each route" });
});

test("historyRow keeps an unknown kind as its own text and survives missing fields", () => {
  assert.deepEqual(historyRow(event("something_new", { actor: null })), { who: "", what: "something_new" });
  assert.deepEqual(historyRow(event("moved", { detail: null })), { who: "You", what: "Moved from  to " });
  assert.deepEqual(historyRow(undefined), { who: "", what: "" });
});

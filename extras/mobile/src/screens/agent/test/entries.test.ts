import test from "node:test";
import assert from "node:assert/strict";
import { answerText, buildEntries, countHelpers, openQuestions, summariseToolRun } from "../entries.ts";
import type { ChatItem, Terminal } from "../../../core/protocol.ts";
import type { OutboxItem } from "../../../core/outbox.ts";

function tool(id: string, title: string, name = ""): ChatItem {
  return {
    id,
    at: 1,
    kind: "tool",
    tool: { name, title, status: "ok" },
  };
}

function terminal(address: string, parent: string | null = null): Terminal {
  return {
    address,
    parent,
    space: null,
    tab: null,
    name: null,
    title: "",
    cwd: "",
    startedAt: null,
    program: null,
    template: null,
    status: null,
    since: null,
    cols: null,
    rows: null,
    chat: null,
  };
}

test("consecutive tool items are grouped and the summary counts them", () => {
  const tools = [
    tool("1", "Read power.py"),
    tool("2", "Read test.py"),
    tool("3", "Edited power.py"),
  ];
  assert.equal(summariseToolRun(tools), "Read 2 files, edited 1");
  const items: ChatItem[] = [
    { id: "u1", at: 1, kind: "user", text: "hi" },
    ...tools,
    { id: "a1", at: 2, kind: "assistant", text: "done" },
    tool("4", "Ran npm test"),
  ];
  const entries = buildEntries(items, [], "mac", "t1");
  assert.deepEqual(
    entries.map((entry) => (entry.type === "item" ? entry.item.id : entry.type)),
    ["u1", "head", "tools", "a1", "4"],
  );
  assert.deepEqual(
    entries.map((entry) => entry.key),
    ["i:u1", "h:1", "t:1", "i:a1", "i:4"],
  );
});

test("outbox items for this agent follow the chat in createdAt order", () => {
  const items: ChatItem[] = [{ id: "a1", at: 1, kind: "assistant", text: "hi" }];
  const outbox: OutboxItem[] = [
    {
      clientId: "later",
      environment: "mac",
      terminal: "t1",
      text: "second",
      createdAt: 20,
      state: "waiting",
      error: null,
    },
    {
      clientId: "other",
      environment: "mac",
      terminal: "t2",
      text: "elsewhere",
      createdAt: 10,
      state: "failed",
      error: "no",
    },
    {
      clientId: "first",
      environment: "mac",
      terminal: "t1",
      text: "first",
      createdAt: 10,
      state: "failed",
      error: "bad",
    },
  ];
  const entries = buildEntries(items, outbox, "mac", "t1");
  assert.deepEqual(entries.map((entry) => entry.key), ["h:a1", "i:a1", "o:first", "o:later"]);
});

test("countHelpers counts every descendant and ignores other terminals", () => {
  const list = [
    terminal("lead"),
    terminal("h1", "lead"),
    terminal("h2", "h1"),
    terminal("other"),
  ];
  assert.equal(countHelpers(list, "lead"), 2);
  assert.equal(countHelpers(list, "other"), 0);
  assert.equal(countHelpers(list, "missing"), 0);
});

test("an open question closes once the user has said something", () => {
  const ask = (id: string, answers = {}): ChatItem => ({
    id,
    at: 1,
    kind: "question",
    question: {
      questions: [{ id: "0", header: "", text: `${id}?`, options: [{ label: "Yes" }] }],
      answers,
      reply: "message",
    },
  });
  const say = (id: string, kind: ChatItem["kind"]): ChatItem => ({ id, at: 1, kind, text: "hi" });
  const ids = (items: ChatItem[], pending = false) =>
    openQuestions(items, pending).map((item) => item.id);

  assert.deepEqual(ids([ask("a"), say("m", "assistant"), say("h", "agent"), ask("b")]), ["a", "b"]);
  assert.deepEqual(ids([ask("a"), say("u", "user"), ask("b")]), ["b"]);
  assert.deepEqual(ids([ask("a", { 0: "Yes" })]), []);
  assert.deepEqual(ids([ask("a")], true), []);
  const waiting = ask("c");
  waiting.question!.reply = undefined;
  assert.deepEqual(ids([waiting]), []);

  assert.equal(answerText([{ question: "a?", label: "Yes" }]), "Yes");
  assert.equal(
    answerText([{ question: "a?", label: "Yes" }, { question: "b?", label: "No" }]),
    "a?\nYes\n\nb?\nNo",
  );
});

test("the agent's work between two messages to it is one card, opened by a head row", () => {
  const items: ChatItem[] = [
    { id: "u1", at: 1, kind: "user", text: "Context menu is super squashed, clean it up" },
    { id: "th", at: 2, kind: "thinking", text: "Reading the menus" },
    tool("r1", "Read the Kanban menus' layout and styles", "bash"),
    tool("r2", "Read the board and more menus' markup", "bash"),
    { id: "a1", at: 3, kind: "assistant", text: "The rows are cramped." },
    { id: "u2", at: 4, kind: "user", text: "Clean up the shader" },
    { id: "ag", at: 5, kind: "agent", text: "Report", from: "t2" },
    { id: "a2", at: 6, kind: "assistant", text: "Done." },
  ];
  const entries = buildEntries(items, [], "mac", "t1");
  const shape = entries.map((entry) => {
    if (entry.type === "head") return entry.key;
    if (entry.type === "outbox") return entry.key;
    return `${entry.key}${entry.card ? (entry.end ? " end" : " card") : ""}`;
  });
  assert.deepEqual(shape, [
    "i:u1",
    "h:th",
    "i:th card",
    "t:r1 card",
    "i:a1 end",
    "i:u2",
    "i:ag",
    "h:a2",
    "i:a2 end",
  ]);
  const head = entries[1];
  assert.equal(head.type === "head" ? head.at : null, 2);
});

test("a turn that is only a lone tool still closes its card", () => {
  const entries = buildEntries([tool("x", "Ran npm test", "bash")], [], "mac", "t1");
  assert.deepEqual(
    entries.map((entry) => (entry.type === "item" ? `${entry.key} ${entry.end}` : entry.key)),
    ["h:x", "i:x true"],
  );
});

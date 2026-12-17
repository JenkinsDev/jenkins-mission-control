import test from "node:test";
import assert from "node:assert/strict";
import { createInbox } from "../inbox.ts";
import type { EnvironmentInfo, State } from "../protocol.ts";
import {
  createFakeConnection,
  emptyState,
  makeTerminal,
} from "../testing.ts";

function stateWith(
  environment: EnvironmentInfo,
  terminals: State["terminals"],
): State {
  return emptyState(environment, {
    spaces: [
      {
        id: "s1",
        name: "Work",
        folder: "/work",
        tabs: [
          { id: "tab1", name: "Main", terminals: terminals.map((terminal) => terminal.address) },
          { id: "tab2", name: "Scratch", terminals: [] },
        ],
      },
    ],
    terminals,
  });
}

test("inbox sections follow status, newest first, with helpers under their lead", () => {
  const env: EnvironmentInfo = { id: "mac", name: "Mac" };
  const terminals = [
    makeTerminal({
      address: "lead-working",
      name: "",
      title: "✻ Fix the bug",
      status: "working",
      since: 100,
      template: "claude",
    }),
    makeTerminal({
      address: "helper-done",
      parent: "lead-working",
      status: "done",
      name: "",
      title: "OC | Read file",
      since: 90,
      program: "codex",
      template: "codex",
    }),
    makeTerminal({
      address: "lead-blocked",
      name: "Deploy",
      title: "Deploy",
      status: "blocked",
      message: "Waiting for your answer",
      since: 50,
      program: "claude",
      template: "claude",
      space: "s1",
      tab: "tab2",
    }),
    makeTerminal({
      address: "helper-working",
      parent: "lead-blocked",
      status: "working",
      name: "Check",
      since: 60,
    }),
    makeTerminal({
      address: "lead-done",
      name: "Finished task",
      status: "done",
      since: 80,
      program: "codex",
      template: "codex-high",
    }),
    makeTerminal({
      address: "lead-idle",
      name: "Idle task",
      status: "idle",
      since: 70,
    }),
    makeTerminal({
      address: "lead-error",
      name: "Broken task",
      status: "error",
      since: 40,
    }),
    makeTerminal({
      address: "shell",
      program: "fish",
      status: null,
      chat: null,
      name: "fish",
    }),
  ];
  const connection = createFakeConnection("mac", {
    environment: env,
    state: stateWith(env, terminals),
  });
  const inbox = createInbox([connection]);
  const snapshot = inbox.getSnapshot();

  assert.deepEqual(
    snapshot.sections.map((section) => [section.key, section.title]),
    [
      ["blocked", "Needs you"],
      ["done", "Finished"],
      ["working", "Working"],
      ["idle", "Idle"],
      ["stalled", "Stalled"],
    ],
  );
  const byKey = new Map(
    snapshot.sections.map((section) => [section.key, section.cards.map((card) => card.address)]),
  );
  assert.deepEqual(byKey.get("blocked"), ["lead-blocked"]);
  assert.deepEqual(byKey.get("done"), ["lead-done"]);
  assert.deepEqual(byKey.get("working"), ["lead-working"]);
  assert.deepEqual(byKey.get("idle"), ["lead-idle"]);
  assert.deepEqual(byKey.get("stalled"), ["lead-error"]);
  const stalled = snapshot.sections[4].cards[0];
  assert.equal(stalled.status, "stalled");
  assert.equal(stalled.terminalStatus, "error");

  const working = snapshot.sections[2].cards[0];
  assert.equal(working.name, "Fix the bug");
  assert.equal(working.key, "mac:lead-working");
  assert.equal(working.tool, "claude");
  assert.equal(working.spaceName, "Work");
  assert.equal(working.tabName, "Main");
  assert.equal(working.subs.length, 1);
  assert.equal(working.subs[0].address, "helper-done");
  assert.equal(working.subs[0].status, "idle");
  assert.equal(working.subs[0].name, "Read file");
  assert.equal(working.subs[0].tool, "codex");

  const finished = snapshot.sections[1].cards[0];
  assert.equal(finished.tool, "codex · codex-high");

  const blocked = snapshot.sections[0].cards[0];
  assert.equal(blocked.name, "Deploy");
  assert.equal(blocked.message, "Waiting for your answer");
  assert.equal(blocked.tabName, "Scratch");
  assert.equal(blocked.subs[0].status, "working");
  assert.equal(blocked.offline, false);
  inbox.dispose();
});

test("an errored helper marks its lead stalled, not blocked", () => {
  const env: EnvironmentInfo = { id: "mac", name: "Mac" };
  const connection = createFakeConnection("mac", {
    environment: env,
    state: stateWith(env, [
      makeTerminal({ address: "lead", name: "Lead", status: "working", since: 20 }),
      makeTerminal({
        address: "helper",
        parent: "lead",
        name: "Helper",
        status: "error",
        since: 10,
      }),
    ]),
  });
  const inbox = createInbox([connection]);
  const snapshot = inbox.getSnapshot();
  assert.deepEqual(
    snapshot.sections.find((section) => section.key === "stalled")?.cards.map((card) => card.address),
    ["lead"],
  );
  assert.equal(
    snapshot.sections.find((section) => section.key === "blocked")?.cards.length,
    0,
  );
  const lead = snapshot.sections.find((section) => section.key === "stalled")?.cards[0];
  assert.equal(lead?.subs[0].status, "stalled");
  inbox.dispose();
});

test("inbox keeps the last state of an offline machine and separates keys per machine", () => {
  const macEnv: EnvironmentInfo = { id: "mac", name: "Mac" };
  const linuxEnv: EnvironmentInfo = { id: "linux", name: "Linux" };
  const mac = createFakeConnection("mac", {
    environment: macEnv,
    state: stateWith(macEnv, [
      makeTerminal({ address: "t1", name: "Mac agent", status: "working", since: 10 }),
    ]),
  });
  const linux = createFakeConnection("linux", {
    environment: linuxEnv,
    state: stateWith(linuxEnv, [
      makeTerminal({ address: "t1", name: "Linux agent", status: "working", since: 20 }),
    ]),
  });
  linux.setStatus("offline");
  const inbox = createInbox([mac, linux]);
  let snapshot = inbox.getSnapshot();

  const working = snapshot.sections[2].cards;
  assert.equal(working.length, 2);
  assert.equal(working[0].key, "linux:t1");
  assert.equal(working[0].offline, true);
  assert.equal(working[0].connection, "offline");
  assert.equal(working[0].environmentName, "Linux");
  assert.equal(working[1].key, "mac:t1");
  assert.equal(working[1].offline, false);
  assert.deepEqual(
    snapshot.machines.map((machine) => [machine.id, machine.status, machine.offline]),
    [
      ["mac", "online", false],
      ["linux", "offline", true],
    ],
  );

  let notifications = 0;
  inbox.subscribe(() => {
    notifications += 1;
  });
  mac.setStatus("offline");
  snapshot = inbox.getSnapshot();
  assert.equal(notifications, 1);
  assert.equal(snapshot.sections[2].cards.every((card) => card.offline), true);

  const replacement = createFakeConnection("mac", {
    status: "offline",
    environment: macEnv,
    state: null,
  });
  inbox.setConnections([replacement]);
  snapshot = inbox.getSnapshot();
  assert.equal(snapshot.sections[2].cards.length, 0);
  assert.deepEqual(snapshot.machines.map((machine) => machine.id), ["mac"]);
  inbox.dispose();
});

/// <reference types="node" />
import test from "node:test";
import assert from "node:assert/strict";

import type {
  InboxCard,
  InboxMachine,
  InboxSection,
  InboxSnapshot,
  InboxStatus,
  InboxSubCard,
} from "../../../core/index.ts";
import { makeTerminal } from "../../../core/testing.ts";
import {
  ageLabel,
  cardCountsByEnvironment,
  closeNote,
  connectionNotice,
  descendantCount,
  doingLine,
  failureText,
  inboxTitle,
  isLoadingInbox,
  lastSeenLabel,
  machineChips,
  offlineMachines,
  offlineSubtitle,
  resolveTarget,
  sameCardRow,
  toCardRow,
  visibleSections,
} from "../model.ts";

function makeCard(overrides: Partial<InboxCard> = {}): InboxCard {
  const address = overrides.address ?? "lead";
  const base: InboxCard = {
    key: `mac:${address}`,
    environment: "mac",
    environmentName: "MacBook Pro",
    address,
    status: "working",
    terminalStatus: "working",
    offline: false,
    connection: "online",
    name: "Power analysis",
    title: "Power analysis",
    message: null,
    spaceId: "s1",
    spaceName: "Vega Omega",
    tabId: "t1",
    tabName: "Main",
    tool: "claude",
    since: 1_000_000,
    terminal: makeTerminal({ address, status: "working" }),
    subs: [],
  };
  return { ...base, ...overrides };
}

function makeSub(address: string, overrides: Partial<InboxSubCard> = {}): InboxSubCard {
  const terminal =
    overrides.terminal ??
    makeTerminal({
      address,
      parent: "lead",
      name: "",
      title: "",
      status: "working",
    });
  return {
    key: `mac:${address}`,
    environment: "mac",
    address,
    status: "working",
    name: address,
    message: null,
    tool: "claude",
    terminal,
    ...overrides,
  };
}

function makeMachine(overrides: Partial<InboxMachine> & { id: string }): InboxMachine {
  return {
    name: overrides.id,
    status: "offline",
    offline: true,
    epoch: 1,
    ...overrides,
  };
}

function section(key: InboxStatus, title: string, cards: InboxCard[]): InboxSection {
  return { key, title, cards };
}

function snapshot(sections: InboxSection[], machines: InboxMachine[] = []): InboxSnapshot {
  return { sections, machines };
}

test("inboxTitle reports blocked agents", () => {
  const two = [
    section("blocked", "Needs you", [makeCard({ address: "a" }), makeCard({ address: "b" })]),
  ];
  assert.equal(inboxTitle(two), "2 need you");
  assert.equal(inboxTitle([section("blocked", "Needs you", [makeCard()])]), "1 needs you");
  assert.equal(inboxTitle([section("working", "Working", [makeCard()])]), "Inbox");
});

test("visibleSections filters by machine and drops empty sections", () => {
  const sections = [
    section("blocked", "Needs you", [
      makeCard({ address: "a", key: "mac:a", environment: "mac" }),
      makeCard({ address: "b", key: "linux:b", environment: "linux" }),
    ]),
    section("done", "Finished", [
      makeCard({ address: "c", key: "linux:c", environment: "linux" }),
    ]),
    section("idle", "Idle", []),
  ];
  assert.deepEqual(
    visibleSections(sections, "mac").map((entry) => [
      entry.key,
      entry.cards.map((card) => card.key),
    ]),
    [["blocked", ["mac:a"]]],
  );
  assert.deepEqual(
    visibleSections(sections, null).map((entry) => entry.key),
    ["blocked", "done"],
  );
});

test("machineChips counts agents per machine", () => {
  const sections = [
    section("blocked", "Needs you", [
      makeCard({ environment: "mac", key: "mac:a" }),
      makeCard({ environment: "linux", key: "linux:b" }),
    ]),
    section("working", "Working", [makeCard({ environment: "mac", key: "mac:c" })]),
  ];
  const machines = [
    makeMachine({ id: "mac", name: "MacBook Pro", status: "online", offline: false }),
    makeMachine({ id: "linux", name: "Linux" }),
  ];
  assert.deepEqual(machineChips(sections, machines), [
    { value: "all", label: "All", count: 3 },
    { value: "mac", label: "MacBook Pro", count: 2 },
    { value: "linux", label: "Linux", count: 1 },
  ]);
  assert.deepEqual(
    Array.from(cardCountsByEnvironment(sections).entries()),
    [
      ["mac", 2],
      ["linux", 1],
    ],
  );
});

test("offlineMachines keeps offline and unauthorised machines at the bottom", () => {
  const machines = [
    makeMachine({ id: "mac", status: "online", offline: false }),
    makeMachine({ id: "desktop", status: "offline" }),
    makeMachine({ id: "laptop", status: "unauthorised" }),
    makeMachine({ id: "new", status: "connecting" }),
  ];
  assert.deepEqual(
    offlineMachines(machines, null).map((machine) => machine.id),
    ["desktop", "laptop"],
  );
  assert.deepEqual(
    offlineMachines(machines, "laptop").map((machine) => machine.id),
    ["laptop"],
  );
});

test("isLoadingInbox is true only while all machines connect with no cards", () => {
  const connecting = [
    makeMachine({ id: "mac", status: "connecting" }),
    makeMachine({ id: "desktop", status: "connecting" }),
  ];
  assert.equal(isLoadingInbox(snapshot([], connecting)), true);
  assert.equal(isLoadingInbox(snapshot([], [makeMachine({ id: "mac", status: "online", offline: false })])), false);
  assert.equal(
    isLoadingInbox(snapshot([section("working", "Working", [makeCard()])], connecting)),
    false,
  );
});

test("ageLabel and lastSeenLabel", () => {
  const now = 10_000_000;
  assert.equal(ageLabel(now - 30_000, now), "now");
  assert.equal(ageLabel(now - 2 * 60_000, now), "2m");
  assert.equal(ageLabel(now - 3 * 3600_000, now), "3h");
  assert.equal(ageLabel(now - 2 * 86400_000, now), "2d");
  assert.equal(ageLabel(null, now), "");

  assert.equal(lastSeenLabel(now - 30_000, now), "just now");
  assert.equal(lastSeenLabel(now - 60_000, now), "1 minute ago");
  assert.equal(lastSeenLabel(now - 48 * 60_000, now), "48 minutes ago");
  assert.equal(lastSeenLabel(now - 3600_000, now), "1 hour ago");
  assert.equal(lastSeenLabel(now - 86400_000, now), "1 day ago");
  assert.equal(lastSeenLabel(null, now), null);
  assert.equal(offlineSubtitle(now - 48 * 60_000, now, 3), "Last seen 48 minutes ago, 3 agents");
  assert.equal(offlineSubtitle(now - 2 * 60_000, now, 1), "Last seen 2 minutes ago, 1 agent");
  assert.equal(offlineSubtitle(now - 2 * 60_000, now, 0), "Last seen 2 minutes ago");
  assert.equal(offlineSubtitle(null, now, 0), "Offline");
});

test("doingLine follows the desktop wording", () => {
  assert.equal(
    doingLine(
      makeCard({
        status: "blocked",
        terminalStatus: "blocked",
        message: "Which fills should count as settled?",
      }),
    ),
    "Waiting for your answer · Which fills should count as settled?",
  );
  assert.equal(
    doingLine(makeCard({ status: "blocked", terminalStatus: "blocked", message: null })),
    "Waiting for your answer",
  );
  assert.equal(doingLine(makeCard({ message: "Comparing sample sizes" })), "Comparing sample sizes");
  assert.equal(
    doingLine(makeCard({ name: "Power analysis", title: "Comparing sample sizes" })),
    "Comparing sample sizes",
  );
  assert.equal(doingLine(makeCard({ name: "Power analysis", title: "Power analysis" })), null);
});

test("toCardRow builds card and helper rows", () => {
  const helperOne = makeSub("h1", { name: "ds-power", message: "Running the bootstrap" });
  const helperTwo = makeSub("h2", {
    name: "ds-diversity",
    terminal: makeTerminal({ address: "h2", parent: "lead", title: "OC | Read results" }),
  });
  const helperThree = makeSub("h3", { name: "ds-fills", message: "Reported back" });
  const helperFour = makeSub("h4", { name: "ds-extra", message: "Done" });
  const card = makeCard({
    address: "lead",
    name: "Power analysis",
    status: "working",
    message: "Comparing the two sample sizes",
    since: 31 * 60_000,
    subs: [helperOne, helperTwo, helperThree, helperFour],
  });
  const now = 31 * 60_000 + 31 * 60_000;
  const collapsed = toCardRow(card, now, false);
  assert.equal(collapsed.age, "31m");
  assert.equal(collapsed.line, "Comparing the two sample sizes");
  assert.equal(collapsed.subtitle, "Vega Omega · MacBook Pro");
  assert.equal(collapsed.helpers.length, 3);
  assert.equal(collapsed.moreLabel, "+1 more");
  assert.equal(collapsed.helpers[0].name, "ds-power");
  assert.equal(collapsed.helpers[0].line, "Running the bootstrap");
  assert.equal(collapsed.helpers[1].line, "Read results");

  const expanded = toCardRow(card, now, true);
  assert.equal(expanded.helpers.length, 4);
  assert.equal(expanded.moreLabel, "Show fewer");
  assert.equal(expanded.helpers[3].name, "ds-extra");
  assert.equal(sameCardRow(collapsed, toCardRow(card, now, false)), true);
  assert.equal(sameCardRow(collapsed, expanded), false);
  assert.equal(
    sameCardRow(collapsed, toCardRow({ ...card, name: "Other" }, now, false)),
    false,
  );

  const offline = toCardRow(makeCard({ connection: "offline", offline: true }), now, false);
  assert.equal(offline.subtitle, "Vega Omega · MacBook Pro · offline");
  const unauthorised = toCardRow(
    makeCard({ connection: "unauthorised", offline: true }),
    now,
    false,
  );
  assert.equal(unauthorised.subtitle, "Vega Omega · MacBook Pro · needs pairing again");
});

test("descendantCount and closeNote say how many helpers close", () => {
  const helper = makeSub("helper", {
    terminal: makeTerminal({ address: "helper", parent: "lead" }),
  });
  const leaf = makeSub("leaf", {
    terminal: makeTerminal({ address: "leaf", parent: "helper" }),
  });
  const other = makeSub("other", {
    terminal: makeTerminal({ address: "other", parent: "lead" }),
  });
  const subs = [helper, leaf, other];
  assert.equal(descendantCount(subs, "lead"), 3);
  assert.equal(descendantCount(subs, "helper"), 1);
  assert.equal(descendantCount(subs, "leaf"), 0);
  assert.equal(closeNote(1), "Closes the agent and ends 1 helper.");
  assert.equal(closeNote(2), "Closes the agent and ends 2 helpers.");
  assert.equal(closeNote(0), "Closes the agent. No helpers close with it.");
  assert.equal(closeNote(2, "helper"), "Closes the helper and ends 2 helpers.");
});

test("resolveTarget handles leads, helpers, offline and missing cards", () => {
  const helper = makeSub("helper", {
    name: "ds-power",
    status: "working",
    terminal: makeTerminal({ address: "helper", parent: "lead", status: "working" }),
  });
  const leaf = makeSub("leaf", {
    status: "idle",
    terminal: makeTerminal({ address: "leaf", parent: "helper", status: "idle" }),
  });
  const card = makeCard({
    address: "lead",
    status: "blocked",
    terminalStatus: "blocked",
    subs: [helper, leaf],
  });
  const snap = snapshot([section("blocked", "Needs you", [card])]);

  const lead = resolveTarget(snap, { cardKey: card.key, helperKey: null });
  if (!lead) throw new Error("missing lead target");
  assert.equal(lead.environment, "mac");
  assert.equal(lead.address, "lead");
  assert.equal(lead.role, "agent");
  assert.equal(lead.online, true);
  assert.equal(lead.canStop, true);
  assert.equal(lead.helperCount, 2);
  assert.equal(lead.subtitle, "Vega Omega · MacBook Pro · claude");

  const helperTarget = resolveTarget(snap, { cardKey: card.key, helperKey: helper.key });
  if (!helperTarget) throw new Error("missing helper target");
  assert.equal(helperTarget.address, "helper");
  assert.equal(helperTarget.role, "helper");
  assert.equal(helperTarget.name, "ds-power");
  assert.equal(helperTarget.helperCount, 1);
  assert.equal(helperTarget.canStop, true);
  assert.equal(helperTarget.subtitle, "Vega Omega · MacBook Pro · helper");

  assert.equal(resolveTarget(snap, { cardKey: card.key, helperKey: "mac:missing" }), null);
  assert.equal(resolveTarget(snap, { cardKey: "mac:missing", helperKey: null }), null);

  const offlineCard = makeCard({
    address: "off",
    key: "mac:off",
    connection: "offline",
    offline: true,
  });
  const offlineSnap = snapshot([section("blocked", "Needs you", [offlineCard])]);
  const offlineTarget = resolveTarget(offlineSnap, { cardKey: offlineCard.key, helperKey: null });
  if (!offlineTarget) throw new Error("missing offline target");
  assert.equal(offlineTarget.online, false);
  assert.equal(offlineTarget.canStop, false);

  const doneCard = makeCard({ address: "done", key: "mac:done", status: "done", terminalStatus: "done" });
  const doneSnap = snapshot([section("done", "Finished", [doneCard])]);
  const doneTarget = resolveTarget(doneSnap, { cardKey: doneCard.key, helperKey: null });
  if (!doneTarget) throw new Error("missing done target");
  assert.equal(doneTarget.canStop, false);
});

test("failureText and connectionNotice name what failed", () => {
  assert.equal(
    failureText("stop this turn", new Error("Machine is offline")),
    "Could not stop this turn: Machine is offline",
  );
  assert.equal(failureText("close the agent", "no route"), "Could not close the agent: no route");
  assert.equal(failureText("stop this turn", null), "Could not stop this turn.");
  assert.equal(connectionNotice("Desktop", "online"), null);
  assert.equal(
    connectionNotice("Desktop", "offline"),
    "Stop and close are disabled while Desktop is offline.",
  );
  assert.equal(
    connectionNotice("Desktop", "unauthorised"),
    "Pair Desktop again to use its agents.",
  );
  assert.equal(
    connectionNotice("Desktop", "connecting"),
    "Actions are disabled while Desktop connects.",
  );
});

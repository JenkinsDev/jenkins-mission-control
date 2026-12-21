import test from "node:test";
import assert from "node:assert/strict";
import {
  CALLOUT_LOOKUP_PATH,
  PENDING_PATH,
  RECENT_PATH,
  answerMessage,
  answeredOptions,
  createCallouts,
  pickedAnswer,
  togglePick,
} from "../callouts.ts";
import type { Callout } from "../callouts.ts";
import { createKanban } from "../kanban.ts";
import type { EnvironmentInfo } from "../protocol.ts";
import { createFakeConnection, emptyState, flush } from "../testing.ts";

const MAC: EnvironmentInfo = { id: "mac", name: "Mac" };
const LINUX: EnvironmentInfo = { id: "linux", name: "Linux" };

function callout(overrides: Partial<Callout> & { id: number }): Callout {
  return {
    kind: "decision",
    agent: "t1",
    card: null,
    title: "A question",
    body: "The body",
    created_at: 1000,
    read_at: null,
    closed_at: null,
    answer: null,
    options: null,
    ...overrides,
  };
}

function setup(initialFail = false, pollMs?: number) {
  const linux = createFakeConnection("linux", {
    environment: LINUX,
    state: emptyState(LINUX, { kanban: { available: false } }),
  });
  const mac = createFakeConnection("mac", {
    environment: MAC,
    state: emptyState(MAC, { kanban: { available: true } }),
  });

  let list: Callout[] = [
    callout({ id: 1, created_at: 1000 }),
    callout({ id: 2, kind: "note", created_at: 2000 }),
  ];
  let failGet = initialFail;
  const calls: { method: string; path: string; body?: unknown }[] = [];

  mac.setRequestHandler((method, params) => {
    assert.equal(method, "kanban.request");
    const request = params as { method: string; path: string; body?: unknown };
    calls.push(request);
    if (
      request.method === "GET" &&
      (request.path === PENDING_PATH ||
        request.path === RECENT_PATH ||
        request.path === CALLOUT_LOOKUP_PATH)
    ) {
      if (failGet) {
        return { status: 500, body: { error: { code: "internal", message: "Boom" } } };
      }
      const newest = [...list].sort((a, b) => b.id - a.id);
      const answer =
        request.path === PENDING_PATH
          ? newest.filter((entry) =>
              entry.kind === "decision" ? entry.closed_at === null : entry.read_at === null,
            )
          : request.path === RECENT_PATH
            ? newest.slice(0, 50)
            : newest.slice(0, 500);
      return { status: 200, body: { callouts: answer, rev: 1 } };
    }
    if (request.method === "PATCH") {
      const match = /^\/callouts\/(\d+)$/.exec(request.path);
      assert.ok(match);
      const id = Number(match[1]);
      const patch = (request.body ?? {}) as { read?: boolean; closed?: boolean; answer?: string };
      const existing = list.find((entry) => entry.id === id);
      assert.ok(existing);
      const updated: Callout = { ...existing };
      if (patch.read === true) updated.read_at = 3000;
      if (patch.closed === true) {
        updated.closed_at = 3000;
        updated.read_at = 3000;
      }
      if (typeof patch.answer === "string") {
        updated.answer = patch.answer;
        updated.closed_at = 3000;
        updated.read_at = 3000;
      }
      list = list.map((entry) => (entry.id === id ? updated : entry));
      return { status: 200, body: updated };
    }
    return { status: 404, body: { error: { code: "not_found", message: "No route" } } };
  });

  const kanban = createKanban([linux, mac]);
  const callouts = createCallouts(kanban, pollMs ? { pollMs } : {});
  return {
    linux,
    mac,
    kanban,
    callouts,
    calls,
    setList(next: Callout[]) {
      list = next;
    },
    setFailGet(value: boolean) {
      failGet = value;
    },
  };
}

test("callouts load from each machine's kanban server and refresh on board rev", async () => {
  const { mac, kanban, callouts, calls, setList } = setup();
  await flush();

  let snapshot = callouts.getSnapshot();
  assert.equal(snapshot.machines.length, 1);
  assert.equal(snapshot.machines[0].machineId, "mac");
  assert.equal(snapshot.machines[0].machineName, "Mac");
  assert.equal(snapshot.machines[0].online, true);
  assert.equal(snapshot.machines[0].error, null);
  assert.deepEqual(
    snapshot.machines[0].callouts.map((entry) => entry.id),
    [2, 1],
  );
  assert.deepEqual(calls.slice(0, 2), [
    { method: "GET", path: PENDING_PATH },
    { method: "GET", path: RECENT_PATH },
  ]);

  setList([
    callout({ id: 1, created_at: 1000 }),
    callout({ id: 2, kind: "note", created_at: 2000 }),
    callout({ id: 3, kind: "note", created_at: 3000, title: "New" }),
  ]);
  mac.emit("kanban", { rev: 5 });
  await flush();
  assert.equal(calls.length, 4);
  assert.deepEqual(calls.slice(2), [
    { method: "GET", path: PENDING_PATH },
    { method: "GET", path: RECENT_PATH },
  ]);
  snapshot = callouts.getSnapshot();
  assert.deepEqual(
    snapshot.machines[0].callouts.map((entry) => entry.id),
    [3, 2, 1],
  );

  callouts.dispose();
  kanban.dispose();
});

test("callouts keep the last list offline and answer, close and mark read with PATCH", async () => {
  const { mac, kanban, callouts, calls } = setup();
  await flush();

  await callouts.answer("mac", 1, "Yes");
  assert.deepEqual(calls.at(-1), {
    method: "PATCH",
    path: "/callouts/1",
    body: { answer: "Yes" },
  });
  let first = callouts.getSnapshot().machines[0].callouts.find((entry) => entry.id === 1);
  assert.ok(first);
  assert.equal(first.answer, "Yes");
  assert.equal(first.closed_at, 3000);
  assert.equal(first.read_at, 3000);

  await callouts.markRead("mac", 2);
  assert.deepEqual(calls.at(-1), {
    method: "PATCH",
    path: "/callouts/2",
    body: { read: true },
  });
  const note = callouts.getSnapshot().machines[0].callouts.find((entry) => entry.id === 2);
  assert.ok(note);
  assert.equal(note.read_at, 3000);

  await callouts.close("mac", 1);
  assert.deepEqual(calls.at(-1), {
    method: "PATCH",
    path: "/callouts/1",
    body: { closed: true },
  });

  const before = callouts.getSnapshot();
  mac.setStatus("offline");
  const snapshot = callouts.getSnapshot();
  assert.equal(snapshot.machines[0].online, false);
  assert.deepEqual(
    snapshot.machines[0].callouts.map((entry) => entry.id),
    before.machines[0].callouts.map((entry) => entry.id),
  );
  const count = calls.length;
  await assert.rejects(callouts.answer("mac", 1, "Later"));
  assert.equal(calls.length, count);

  mac.setStatus("online");
  await flush();
  assert.equal(callouts.getSnapshot().machines[0].online, true);
  assert.deepEqual(calls.at(-1), { method: "GET", path: RECENT_PATH });

  callouts.dispose();
  kanban.dispose();
});

test("a failed refresh keeps the last list and reports the error", async () => {
  const fixture = setup();
  await flush();
  fixture.setFailGet(true);
  fixture.mac.emit("kanban", { rev: 9 });
  await flush();
  const machine = fixture.callouts.getSnapshot().machines[0];
  assert.equal(machine.error, "Boom");
  assert.equal(machine.callouts.length, 2);
  fixture.callouts.dispose();
  fixture.kanban.dispose();
});

test("an initial load failure reports the error with an empty list", async () => {
  const fixture = setup(true);
  await flush();
  const machine = fixture.callouts.getSnapshot().machines[0];
  assert.equal(machine.error, "Boom");
  assert.deepEqual(machine.callouts, []);
  fixture.callouts.dispose();
  fixture.kanban.dispose();
});

test("callouts are asked for again on an interval, without a board rev change", async () => {
  const { kanban, callouts, calls, setList } = setup(false, 20);
  await flush();
  assert.equal(calls.length, 2);

  setList([callout({ id: 4, kind: "note", created_at: 4000, title: "Later" })]);
  await new Promise((resolve) => setTimeout(resolve, 50));
  await flush();
  assert.ok(calls.length >= 4);
  assert.deepEqual(
    callouts.getSnapshot().machines[0].callouts.map((entry) => entry.id),
    [4],
  );

  callouts.dispose();
  const after = calls.length;
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.equal(calls.length, after);
  kanban.dispose();
});

test("an open decision older than the newest 50 callouts still shows", async () => {
  const fixture = setup();
  const read = Array.from({ length: 60 }, (_, index) =>
    callout({ id: index + 2, kind: "note", created_at: 2000 + index, read_at: 9000 }),
  );
  fixture.setList([callout({ id: 1, created_at: 1000 }), ...read]);
  fixture.mac.emit("kanban", { rev: 7 });
  await flush();
  const ids = fixture.callouts.getSnapshot().machines[0].callouts.map((entry) => entry.id);
  assert.equal(ids.length, 51);
  assert.equal(ids.at(-1), 1);
  assert.equal(ids[0], 61);
  fixture.callouts.dispose();
  fixture.kanban.dispose();
});

test("answerMessage matches the text the desktop inbox sends", () => {
  assert.equal(
    answerMessage({ id: 7, title: "Push main?" }, "Push main."),
    'Answer to your decision #7 "Push main?": Push main.',
  );
});

test("togglePick toggles on multi-select and replaces otherwise", () => {
  assert.deepEqual(togglePick([], "Ham", true), ["Ham"]);
  assert.deepEqual(togglePick(["Ham"], "Cheese", true), ["Ham", "Cheese"]);
  assert.deepEqual(togglePick(["Ham", "Cheese"], "Ham", true), ["Cheese"]);
  assert.deepEqual(togglePick(["Red"], "Blue", false), ["Blue"]);
  assert.deepEqual(togglePick(["Red"], "Red", false), []);
});

test("pickedAnswer joins the picks in the decision's order", () => {
  const options = ["Cheese", "Ham", "Olives"];
  assert.equal(pickedAnswer(options, ["Olives", "Cheese"]), "Cheese, Olives");
  assert.equal(pickedAnswer(options, []), null);
});

test("answeredOptions reads back single and multi-select answers", () => {
  const options = ["Cheese", "Ham", "Olives"];
  assert.deepEqual(answeredOptions(options, "Ham", false), ["Ham"]);
  assert.deepEqual(answeredOptions(options, "Cheese, Olives", true), ["Cheese", "Olives"]);
  assert.deepEqual(answeredOptions(options, "Cheese, Olives", false), []);
  assert.deepEqual(answeredOptions(options, "Olives, Cheese", true), []);
  assert.deepEqual(answeredOptions(options, "Cheese and something else", true), []);
});

test("callouts read multiple from the server, and false when it's missing", async () => {
  const { callouts, kanban, setList, mac } = setup();
  setList([
    callout({ id: 1, options: ["Cheese", "Ham"], multiple: true }),
    callout({ id: 2, options: ["Red", "Blue"] }),
    callout({ id: 3, options: null, multiple: true }),
  ]);
  mac.emit("kanban", { rev: 2 });
  await flush();
  const byId = new Map(
    callouts.getSnapshot().machines[0].callouts.map((entry) => [entry.id, entry.multiple]),
  );
  assert.equal(byId.get(1), true);
  assert.equal(byId.get(2), false);
  assert.equal(byId.get(3), false);
  callouts.dispose();
  kanban.dispose();
});

test("fetchCallout reads an older callout the lists do not hold", async () => {
  const fixture = setup();
  await flush();
  const read = Array.from({ length: 60 }, (_, index) =>
    callout({ id: index + 2, kind: "note", created_at: 2000 + index, read_at: 9000 }),
  );
  fixture.setList([
    callout({ id: 1, kind: "note", created_at: 1000, read_at: 8000, title: "Old" }),
    ...read,
  ]);
  fixture.mac.emit("kanban", { rev: 7 });
  await flush();
  const ids = fixture.callouts.getSnapshot().machines[0].callouts.map((entry) => entry.id);
  assert.equal(ids.includes(1), false);

  const fetched = await fixture.callouts.fetchCallout("mac", 1);
  assert.ok(fetched);
  assert.equal(fetched.id, 1);
  assert.equal(fetched.title, "Old");
  assert.deepEqual(fixture.calls.at(-1), { method: "GET", path: CALLOUT_LOOKUP_PATH });

  assert.equal(await fixture.callouts.fetchCallout("mac", 999), null);
  fixture.callouts.dispose();
  fixture.kanban.dispose();
});

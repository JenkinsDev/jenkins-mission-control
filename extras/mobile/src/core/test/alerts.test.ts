import test from "node:test";
import assert from "node:assert/strict";
import {
  alertSound,
  alertTag,
  createAlertsLedger,
} from "../alerts.ts";
import type { Alert, AlertsAnswer, AlertKind } from "../alerts.ts";
import { fakeStorage } from "../testing.ts";

function alert(overrides: Partial<Alert> & { id: string }): Alert {
  return {
    kind: "needs_you",
    terminal: "t1",
    callout: null,
    name: "Agent",
    title: null,
    since: 1000,
    ...overrides,
  };
}

function answer(
  environment: { id: string; name: string },
  alerts: Alert[],
): AlertsAnswer {
  return { environment, alerts };
}

const MAC = { id: "mac", name: "Mac" };
const LINUX = { id: "linux", name: "Linux" };

test("alert tags and sounds follow the contract", () => {
  assert.equal(alertTag("mac", "t:t1:1:needs_you:10"), "mac|t:t1:1:needs_you:10");
  const kinds: AlertKind[] = ["needs_you", "decision", "finished", "note"];
  assert.deepEqual(kinds.map(alertSound), [true, true, false, false]);
});

test("first apply is silent and records the ids, later applies post and clear", () => {
  const storage = fakeStorage();
  const ledger = createAlertsLedger(storage);
  const a = alert({ id: "a", terminal: "t1" });
  const b = alert({ id: "b", kind: "decision", terminal: null, callout: 4, title: "Pick", since: 2000 });

  assert.equal(ledger.known("mac"), false);
  assert.deepEqual(ledger.apply("mac", answer(MAC, [a, b])), { post: [], clear: [] });
  assert.equal(ledger.known("mac"), true);

  // Still open: nothing posts and nothing clears. A swiped-away notification
  // is not mentioned in storage, so it stays silenced too.
  assert.deepEqual(ledger.apply("mac", answer(MAC, [a, b])), { post: [], clear: [] });

  // A new alert posts with its machine, sound and tag; a gone one clears.
  const c = alert({ id: "c", kind: "finished", terminal: "t2", name: "Other", since: 3000 });
  const result = ledger.apply("mac", answer(MAC, [b, c]));
  assert.deepEqual(result.clear, ["mac|a"]);
  assert.deepEqual(
    result.post.map((entry) => [entry.machineId, entry.machineName, entry.alert.id, entry.sound, entry.tag]),
    [["mac", "Mac", "c", false, "mac|c"]],
  );
  assert.equal(result.post[0].alert, c);

  // Removing the last alerts clears all remaining tags and keeps the record.
  const empty = ledger.apply("mac", answer(MAC, []));
  assert.deepEqual(empty, {
    post: [],
    clear: ["mac|b", "mac|c"],
  });
  assert.equal(ledger.known("mac"), true);
});

test("sound is chosen per alert kind", () => {
  const storage = fakeStorage();
  const ledger = createAlertsLedger(storage);
  ledger.apply("mac", answer(MAC, []));
  const result = ledger.apply(
    "mac",
    answer(MAC, [
      alert({ id: "n", kind: "needs_you", terminal: "t1" }),
      alert({ id: "f", kind: "finished", terminal: "t2" }),
      alert({ id: "d", kind: "decision", terminal: null, callout: 1 }),
      alert({ id: "m", kind: "note", terminal: null, callout: 2 }),
    ]),
  );
  assert.deepEqual(
    result.post.map((entry) => [entry.alert.id, entry.sound]),
    [
      ["n", true],
      ["f", false],
      ["d", true],
      ["m", false],
    ],
  );
});

test("an empty first answer still counts as a known machine", () => {
  const storage = fakeStorage();
  const ledger = createAlertsLedger(storage);
  ledger.apply("mac", answer(MAC, []));
  assert.equal(ledger.known("mac"), true);
  const result = ledger.apply("mac", answer(MAC, [alert({ id: "a" })]));
  assert.equal(result.post.length, 1);
  assert.equal(result.post[0].alert.id, "a");
});

test("the ledger persists across a new instance on the same storage", () => {
  const storage = fakeStorage();
  const first = createAlertsLedger(storage);
  const a = alert({ id: "a" });
  first.apply("mac", answer(MAC, [a]));

  const second = createAlertsLedger(storage);
  assert.equal(second.known("mac"), true);
  assert.deepEqual(second.apply("mac", answer(MAC, [a])), { post: [], clear: [] });

  const b = alert({ id: "b", terminal: "t2" });
  const posted = second.apply("mac", answer(MAC, [b]));
  assert.deepEqual(posted.post.map((entry) => entry.alert.id), ["b"]);
  assert.deepEqual(posted.clear, ["mac|a"]);

  const third = createAlertsLedger(storage);
  assert.deepEqual(third.apply("mac", answer(MAC, [])), {
    post: [],
    clear: ["mac|b"],
  });
});

test("two machines keep separate records and tags", () => {
  const storage = fakeStorage();
  const ledger = createAlertsLedger(storage);
  const macAlert = alert({ id: "a", terminal: "t1" });
  const linuxAlert = alert({ id: "a", terminal: "t1" });

  ledger.apply("mac", answer(MAC, [macAlert]));
  assert.equal(ledger.known("linux"), false);
  const firstLinux = ledger.apply("linux", answer(LINUX, [linuxAlert]));
  assert.deepEqual(firstLinux, { post: [], clear: [] });

  // A new alert on linux posts while mac stays untouched.
  const linuxNew = alert({ id: "b", terminal: "t2" });
  const result = ledger.apply("linux", answer(LINUX, [linuxAlert, linuxNew]));
  assert.deepEqual(
    result.post.map((entry) => [entry.machineId, entry.machineName, entry.tag]),
    [["linux", "Linux", "linux|b"]],
  );
  assert.deepEqual(result.clear, []);
  assert.deepEqual(ledger.apply("mac", answer(MAC, [macAlert])), { post: [], clear: [] });

  // Forgetting one machine leaves the other record intact.
  ledger.forget("linux");
  assert.equal(ledger.known("linux"), false);
  assert.equal(ledger.known("mac"), true);
  assert.deepEqual(ledger.apply("mac", answer(MAC, [macAlert])), { post: [], clear: [] });
});

test("forget clears every tag for the machine and drops its record", () => {
  const storage = fakeStorage();
  const ledger = createAlertsLedger(storage);
  ledger.apply("mac", answer(MAC, [alert({ id: "a" })]));
  ledger.apply("mac", answer(MAC, [alert({ id: "a" }), alert({ id: "b", terminal: "t2" })]));

  assert.deepEqual(ledger.forget("mac"), {
    post: [],
    clear: ["mac|a", "mac|b"],
  });
  assert.equal(ledger.known("mac"), false);
  assert.deepEqual(ledger.forget("mac"), { post: [], clear: [] });

  // The next answer is silent again, as after pairing.
  assert.deepEqual(ledger.apply("mac", answer(MAC, [alert({ id: "a" })])), {
    post: [],
    clear: [],
  });
});

test("suppress keeps the on-screen terminal quiet but records it as seen", () => {
  const storage = fakeStorage();
  const ledger = createAlertsLedger(storage);
  ledger.apply("mac", answer(MAC, []));

  const visible = alert({ id: "t:t1:1:needs_you:10", terminal: "t1" });
  const hidden = alert({ id: "t:t2:1:needs_you:10", terminal: "t2" });
  const callout = alert({ id: "c:7", kind: "decision", terminal: null, callout: 7 });
  const result = ledger.apply(
    "mac",
    answer(MAC, [visible, hidden, callout]),
    { suppress: { terminal: "t2" } },
  );
  assert.deepEqual(
    result.post.map((entry) => entry.alert.id),
    ["t:t1:1:needs_you:10", "c:7"],
  );

  // Later answers do not post the suppressed terminal, and it clears normally.
  assert.deepEqual(
    ledger.apply("mac", answer(MAC, [visible, hidden, callout]), {
      suppress: { terminal: "t2" },
    }),
    { post: [], clear: [] },
  );
  const removed = ledger.apply("mac", answer(MAC, [visible, callout]));
  assert.deepEqual(removed, {
    post: [],
    clear: ["mac|t:t2:1:needs_you:10"],
  });

  // A suppressed alert on the first answer posts nothing anyway, and is remembered.
  const fresh = createAlertsLedger(storage);
  fresh.apply("linux", answer(LINUX, [alert({ id: "x", terminal: "t9" })]), {
    suppress: { terminal: "t9" },
  });
  assert.deepEqual(fresh.apply("linux", answer(LINUX, [alert({ id: "x", terminal: "t9" })])), {
    post: [],
    clear: [],
  });
});

test("corrupt storage is treated as no record", () => {
  for (const raw of [
    "{not json",
    JSON.stringify({ ids: ["a"] }),
    JSON.stringify(["a", 5]),
    "null",
  ]) {
    const storage = fakeStorage({ "mc.alerts.mac": raw });
    const ledger = createAlertsLedger(storage);
    assert.equal(ledger.known("mac"), false);
    const a = alert({ id: "a" });
    assert.deepEqual(ledger.apply("mac", answer(MAC, [a])), { post: [], clear: [] });
    assert.equal(ledger.known("mac"), true);

    const b = alert({ id: "b", terminal: "t2" });
    const result = ledger.apply("mac", answer(MAC, [b]));
    assert.deepEqual(result.post.map((entry) => entry.alert.id), ["b"]);
    assert.deepEqual(result.clear, ["mac|a"]);
  }
});

test("forget on corrupt storage drops the key without failing", () => {
  const storage = fakeStorage({ "mc.alerts.mac": "not json" });
  const ledger = createAlertsLedger(storage);
  assert.deepEqual(ledger.forget("mac"), { post: [], clear: [] });
  assert.equal(storage.getItem("mc.alerts.mac"), null);
  assert.equal(ledger.known("mac"), false);
});

test("storage is the only state, so two ledgers stay consistent", () => {
  const storage = fakeStorage();
  const background = createAlertsLedger(storage);
  const app = createAlertsLedger(storage);
  background.apply("mac", answer(MAC, []));

  const a = alert({ id: "a" });
  const fromApp = app.apply("mac", answer(MAC, [a]));
  assert.deepEqual(fromApp.post.map((entry) => entry.alert.id), ["a"]);
  const fromBackground = background.apply("mac", answer(MAC, [a]));
  assert.deepEqual(fromBackground, { post: [], clear: [] });
});

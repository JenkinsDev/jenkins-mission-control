import test from "node:test";
import assert from "node:assert/strict";
import { RpcError } from "../client.ts";
import { createOutbox, type OutboxSender } from "../outbox.ts";
import {
  createFakeConnection,
  fakeClock,
  fakeStorage,
  flush,
} from "../testing.ts";

interface RecordedCall {
  method: string;
  params: Record<string, unknown>;
  options?: { timeoutMs?: number };
}

function sender(
  id: string,
  respond: (call: RecordedCall, index: number) => Promise<unknown> | unknown,
): OutboxSender & { calls: RecordedCall[] } {
  const calls: RecordedCall[] = [];
  return {
    id,
    calls,
    request: <T = unknown>(
      method: string,
      params?: unknown,
      options?: { timeoutMs?: number },
    ): Promise<T> => {
      const call = { method, params: params as Record<string, unknown>, options };
      calls.push(call);
      try {
        return Promise.resolve(respond(call, calls.length - 1)) as Promise<T>;
      } catch (err) {
        return Promise.reject(err);
      }
    },
  };
}

test("outbox persists, survives a restart, and sends in order per agent once", async () => {
  const storage = fakeStorage();
  const clock = fakeClock(1_000);
  let randomValue = 0.1;
  const random = () => {
    randomValue += 0.1;
    return randomValue;
  };

  const first = createOutbox({ storage, clock, random });
  const a1 = first.enqueue({ environment: "mac", terminal: "t1", text: "first" });
  const a2 = first.enqueue({
    environment: "mac",
    terminal: "t1",
    text: "second",
    files: ["/tmp/shot.png"],
  });
  const b1 = first.enqueue({ environment: "mac", terminal: "t2", text: "other agent" });
  const c1 = first.enqueue({ environment: "linux", terminal: "t1", text: "other machine" });
  assert.equal(a1.state, "waiting");
  assert.equal(a1.error, null);
  assert.equal(first.getSnapshot().items.length, 4);

  // Restart: a fresh store reads the same items with the same client ids.
  const restarted = createOutbox({ storage, clock, random });
  assert.deepEqual(
    restarted.getSnapshot().items.map((item) => [item.clientId, item.text, item.state]),
    [
      [a1.clientId, "first", "waiting"],
      [a2.clientId, "second", "waiting"],
      [b1.clientId, "other agent", "waiting"],
      [c1.clientId, "other machine", "waiting"],
    ],
  );

  let failFirst = true;
  const mac = sender("mac", (call) => {
    if (call.params.clientId === a1.clientId && failFirst) {
      failFirst = false;
      throw new RpcError("unavailable", "offline");
    }
    return { status: "working", started: true };
  });
  await restarted.flush(mac);
  const t1Calls = mac.calls.filter((call) => call.params.terminal === "t1");
  assert.deepEqual(
    t1Calls.map((call) => call.params.text),
    ["first"],
  );
  assert.equal(t1Calls[0].options?.timeoutMs, 90_000);
  assert.equal(
    mac.calls.filter((call) => call.params.terminal === "t2")[0]?.params.text,
    "other agent",
  );
  const afterFail = restarted.getSnapshot().items;
  assert.deepEqual(
    afterFail.map((item) => [item.text, item.state, item.error]),
    [
      ["first", "waiting", "offline"],
      ["second", "waiting", null],
      ["other machine", "waiting", null],
    ],
  );

  // A second attempt after restarting the store again sends the rest.
  const third = createOutbox({ storage, clock, random });
  const mac2 = sender("mac", () => ({ status: "working", started: true }));
  await third.flush(mac2);
  assert.deepEqual(
    mac2.calls.map((call) => call.params.text),
    ["first", "second"],
  );
  assert.deepEqual(mac2.calls[1].params.files, ["/tmp/shot.png"]);
  assert.equal(mac2.calls[0].params.clientId, a1.clientId);
  assert.equal(mac2.calls[1].params.clientId, a2.clientId);
  assert.equal(mac2.calls[0].method, "agent.send");
  assert.equal(mac2.calls[0].options?.timeoutMs, 90_000);

  // Already sent: a later flush sends nothing, and linux is still queued.
  await third.flush(mac2);
  assert.equal(mac2.calls.length, 2);
  assert.deepEqual(
    third.getSnapshot().items.map((item) => item.clientId),
    [c1.clientId],
  );
  const saved = JSON.parse(storage.getItem("mc.outbox") ?? "[]");
  assert.equal(saved.length, 1);
});

test("a refused send stays failed and holds back later messages for that agent", async () => {
  const storage = fakeStorage();
  const clock = fakeClock();
  const outbox = createOutbox({ storage, clock, random: () => 0.2 });
  const bad = outbox.enqueue({ environment: "mac", terminal: "t1", text: "bad" });
  const good = outbox.enqueue({ environment: "mac", terminal: "t1", text: "good" });
  const other = outbox.enqueue({ environment: "mac", terminal: "t2", text: "other" });
  const firstSender = sender("mac", (call) => {
    if (call.params.text === "bad") throw new RpcError("invalid", "bad params");
    return { status: "working", started: true };
  });
  await outbox.flush(firstSender);

  assert.deepEqual(
    firstSender.calls.map((call) => call.params.text).sort(),
    ["bad", "other"],
  );
  let items = outbox.getSnapshot().items;
  assert.deepEqual(
    items.map((item) => [item.clientId, item.state, item.error]),
    [
      [bad.clientId, "failed", "bad params"],
      [good.clientId, "waiting", null],
    ],
  );
  assert.equal(other.clientId === items[1].clientId, false);

  // Retry puts the failed item back in the queue ahead of the later message.
  outbox.retry(bad.clientId);
  items = outbox.getSnapshot().items;
  assert.equal(items[0].state, "waiting");
  assert.equal(items[0].error, null);
  const secondSender = sender("mac", () => ({ status: "working", started: true }));
  await outbox.flush(secondSender);
  assert.deepEqual(
    secondSender.calls.map((call) => call.params.text),
    ["bad", "good"],
  );
  assert.equal(outbox.getSnapshot().items.length, 0);

  // Removing a failed item lets the message behind it go out.
  const outbox2 = createOutbox({ storage: fakeStorage(), clock, random: () => 0.3 });
  const blocked = outbox2.enqueue({ environment: "mac", terminal: "t1", text: "blocked" });
  outbox2.enqueue({ environment: "mac", terminal: "t1", text: "next" });
  await outbox2.flush(
    sender("mac", () => {
      throw new RpcError("blocked", "needs permission");
    }),
  );
  assert.equal(outbox2.getSnapshot().items[0].state, "failed");
  outbox2.remove(blocked.clientId);
  const remaining = outbox2.getSnapshot().items;
  assert.deepEqual(
    remaining.map((item) => [item.text, item.state]),
    [["next", "waiting"]],
  );
  const afterSender = sender("mac", () => ({ status: "working", started: true }));
  await outbox2.flush(afterSender);
  assert.deepEqual(
    afterSender.calls.map((call) => call.params.text),
    ["next"],
  );
});

test("outbox flushes by itself when its machine comes online and after enqueue", async () => {
  const storage = fakeStorage();
  const clock = fakeClock();
  const connection = createFakeConnection("mac", {
    status: "offline",
    environment: { id: "mac", name: "Mac" },
  });
  let release: (() => void) | null = null;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  connection.setRequestHandler(async () => {
    await gate;
    return { status: "working", started: true };
  });
  const outbox = createOutbox({
    storage,
    clock,
    random: () => 0.5,
    connections: [connection],
  });

  outbox.enqueue({ environment: "mac", terminal: "t1", text: "queued offline" });
  await flush();
  assert.equal(connection.requests.length, 0);
  assert.equal(outbox.getSnapshot().items[0].state, "waiting");

  connection.setStatus("online");
  await flush();
  assert.equal(connection.requests.length, 1);
  assert.equal(connection.requests[0].method, "agent.send");
  assert.equal(outbox.getSnapshot().items[0].state, "sending");
  release!();
  await flush();
  assert.equal(outbox.getSnapshot().items.length, 0);

  connection.setRequestHandler(() => ({ status: "working", started: true }));
  outbox.enqueue({ environment: "mac", terminal: "t2", text: "queued online" });
  await flush();
  assert.equal(connection.requests.length, 2);
  assert.equal(connection.requests[1].params.terminal, "t2");
  assert.equal(outbox.getSnapshot().items.length, 0);
  outbox.dispose();
});

test("outbox retries a retryable error with backoff while online", async () => {
  const storage = fakeStorage();
  const clock = fakeClock();
  const connection = createFakeConnection("mac", {
    status: "online",
    environment: { id: "mac", name: "Mac" },
  });
  let attempts = 0;
  connection.setRequestHandler(() => {
    attempts += 1;
    if (attempts === 1) throw new RpcError("unavailable", "offline");
    return { status: "working", started: true };
  });
  const outbox = createOutbox({
    storage,
    clock,
    random: () => 0.5,
    connections: [connection],
  });
  outbox.enqueue({ environment: "mac", terminal: "t1", text: "retry me" });
  await flush();
  assert.equal(connection.requests.length, 1);
  assert.deepEqual(
    outbox.getSnapshot().items.map((item) => [item.state, item.error]),
    [["waiting", "offline"]],
  );

  clock.advance(249);
  await flush();
  assert.equal(connection.requests.length, 1);
  clock.advance(1);
  await flush();
  assert.equal(connection.requests.length, 2);
  assert.equal(outbox.getSnapshot().items.length, 0);
  outbox.dispose();
});

test("outbox loads a saved failed state and restores an interrupted send to waiting", () => {
  const storage = fakeStorage({
    "mc.outbox": JSON.stringify([
      {
        clientId: "a",
        environment: "mac",
        terminal: "t1",
        text: "bad",
        createdAt: 1,
        state: "failed",
        error: "refused",
      },
      {
        clientId: "b",
        environment: "mac",
        terminal: "t1",
        text: "was sending",
        createdAt: 2,
        state: "sending",
        error: null,
      },
    ]),
  });
  const outbox = createOutbox({ storage, clock: fakeClock() });
  assert.deepEqual(
    outbox.getSnapshot().items.map((item) => [item.clientId, item.state, item.error]),
    [
      ["a", "failed", "refused"],
      ["b", "waiting", null],
    ],
  );
});

test("concurrent flushes do not send an item twice", async () => {
  const storage = fakeStorage();
  const clock = fakeClock();
  const outbox = createOutbox({ storage, clock, random: () => 0.3 });
  outbox.enqueue({ environment: "mac", terminal: "t1", text: "once" });
  let release: (() => void) | null = null;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const mac = sender("mac", async () => {
    await gate;
    return { status: "working", started: true };
  });
  const one = outbox.flush(mac);
  const two = outbox.flush(mac);
  release!();
  await Promise.all([one, two]);
  assert.equal(mac.calls.length, 1);
  assert.equal(outbox.getSnapshot().items.length, 0);
});

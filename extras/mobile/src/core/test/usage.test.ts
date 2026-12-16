import test from "node:test";
import assert from "node:assert/strict";
import { createUsage, mergeUsage, parseUsageDoc, type UsageReading } from "../usage.ts";
import { createFakeConnection, flush } from "../testing.ts";

function reading(overrides: Partial<UsageReading> = {}): UsageReading {
  return {
    environment: "mac",
    environmentName: "Mac",
    tool: "claude",
    account: "me@example.com",
    plan: "Max",
    state: "ok",
    error: null,
    at: 100,
    limits: [{ name: "5-hour", left: 80, resets_at: null }],
    ...overrides,
  };
}

test("usage merging counts the same account on two machines once, newest reading wins", () => {
  const merged = mergeUsage([
    reading({
      environment: "mac",
      environmentName: "Mac",
      at: 100,
      limits: [{ name: "5-hour", left: 80, resets_at: 1 }],
    }),
    reading({
      environment: "linux",
      environmentName: "Linux",
      at: 200,
      plan: null,
      limits: [{ name: "5-hour", left: 60, resets_at: 2 }],
    }),
    reading({
      environment: "mac",
      environmentName: "Mac",
      account: null,
      tool: "codex",
      state: "ok",
      at: 50,
    }),
    reading({
      environment: "linux",
      environmentName: "Linux",
      account: null,
      tool: "codex",
      state: "no-limits",
      at: 60,
    }),
    reading({
      environment: "mac",
      environmentName: "Mac",
      tool: "antigravity",
      account: null,
      state: "not-installed",
    }),
    reading({
      environment: "mac",
      environmentName: "Mac",
      tool: "opencode-go",
      account: "key",
      state: "ok",
      at: 70,
    }),
  ]);

  assert.deepEqual(
    merged.map((meter) => [meter.tool, meter.account]),
    [
      ["claude", "me@example.com"],
      ["codex", null],
      ["codex", null],
      ["opencode-go", "key"],
    ],
  );
  const claude = merged[0];
  assert.equal(claude.at, 200);
  assert.equal(claude.plan, "Max");
  assert.deepEqual(claude.limits, [{ name: "5-hour", left: 60, resets_at: 2 }]);
  assert.deepEqual(claude.machines, [
    { id: "linux", name: "Linux" },
    { id: "mac", name: "Mac" },
  ]);
  assert.deepEqual(
    merged.filter((meter) => meter.tool === "codex").map((meter) => meter.machines[0].id),
    ["linux", "mac"],
  );
  assert.equal(merged.some((meter) => meter.tool === "antigravity"), false);
});

test("parseUsageDoc normalises accounts and limits like the desktop mod", () => {
  const readings = parseUsageDoc(
    {
      at: 500,
      accounts: [
        {
          tool: "claude",
          account: "  me@example.com  ",
          plan: " Max ",
          state: "ok",
          at: 400,
          limits: [
            { name: "weekly", left: 140, resets_at: 900 },
            { left: -5 },
            { name: "odd", left: "x" },
          ],
        },
        { tool: "", account: "", state: null },
        "not an account" as never,
      ],
    },
    { id: "mac", name: "Mac" },
  );
  assert.equal(readings.length, 2);
  assert.equal(readings[0].account, "me@example.com");
  assert.equal(readings[0].plan, "Max");
  assert.equal(readings[0].at, 400);
  assert.deepEqual(readings[0].limits, [
    { name: "weekly", left: 100, resets_at: 900 },
    { name: "Limit", left: 0, resets_at: null },
    { name: "odd", left: 0, resets_at: null },
  ]);
  assert.equal(readings[1].tool, "unknown");
  assert.equal(readings[1].account, null);
  assert.equal(readings[1].state, "error");
  assert.equal(readings[1].at, 500);
  assert.deepEqual(readings[1].limits, []);
});

test("usage store refreshes machines without one dead machine delaying another", async () => {
  const live = createFakeConnection("mac", {
    environment: { id: "mac", name: "Mac" },
  });
  let resolveDead: ((value: unknown) => void) | null = null;
  const dead = createFakeConnection("linux", {
    environment: { id: "linux", name: "Linux" },
  });
  dead.setRequestHandler(
    () =>
      new Promise((resolve) => {
        resolveDead = resolve;
      }),
  );
  live.setRequestHandler(() => ({
    at: 10,
    accounts: [
      {
        tool: "claude",
        account: "me@example.com",
        state: "ok",
        at: 10,
        limits: [{ name: "5-hour", left: 75, resets_at: 20 }],
      },
    ],
  }));

  const usage = createUsage([live, dead]);
  const all = usage.refresh();
  await flush();
  // The live machine is visible while the dead machine's request is still out.
  assert.equal(usage.getSnapshot().meters.length, 1);
  assert.equal(usage.getSnapshot().meters[0].machines[0].id, "mac");

  resolveDead!({
    at: 20,
    accounts: [
      {
        tool: "claude",
        account: "me@example.com",
        state: "ok",
        at: 20,
        limits: [{ name: "5-hour", left: 25, resets_at: 40 }],
      },
    ],
  });
  const meters = await all;
  assert.equal(meters.length, 1);
  assert.equal(meters[0].at, 20);
  assert.equal(meters[0].limits[0].left, 25);
  assert.deepEqual(
    meters[0].machines.map((machine) => machine.id),
    ["linux", "mac"],
  );

  // A usage event refreshes the machine that sent it; the other machine's reading stays.
  live.setRequestHandler(() => null);
  live.emit("usage", {});
  await flush();
  assert.equal(usage.getSnapshot().meters.length, 1);
  assert.deepEqual(
    usage.getSnapshot().meters[0].machines.map((machine) => machine.id),
    ["linux"],
  );

  // A new epoch on a machine fetches its usage again.
  let fetches = 0;
  live.setRequestHandler(() => {
    fetches += 1;
    return {
      at: 30,
      accounts: [
        {
          tool: "claude",
          account: "me@example.com",
          state: "ok",
          at: 30,
          limits: [{ name: "5-hour", left: 55, resets_at: 60 }],
        },
      ],
    };
  });
  live.setEpoch(2);
  await flush();
  assert.equal(fetches, 1);
  assert.equal(usage.getSnapshot().meters.length, 1);
  assert.deepEqual(
    usage.getSnapshot().meters[0].machines.map((machine) => machine.id),
    ["linux", "mac"],
  );
  assert.equal(usage.getSnapshot().meters[0].limits[0].left, 55);
  usage.dispose();
});

import test from "node:test";
import assert from "node:assert/strict";
import type { SocketFactory } from "../client.ts";
import { createConnection } from "../connection.ts";
import { createInbox } from "../inbox.ts";
import { createKanban } from "../kanban.ts";
import type { EnvironmentInfo } from "../protocol.ts";
import { createUsage } from "../usage.ts";
import {
  emptyState,
  fakeClock,
  FakeSocket,
  flush,
  installBridge,
  makeTerminal,
} from "../testing.ts";

const MAC: EnvironmentInfo = { id: "mac", name: "Mac", platform: "darwin", version: "1" };
const LINUX: EnvironmentInfo = { id: "linux", name: "Linux", platform: "linux", version: "1" };

test("two machines with one dead: the live machine connects, shows in the inbox and serves usage and kanban", async () => {
  const clock = fakeClock();
  const macState = emptyState(MAC, {
    terminals: [
      makeTerminal({
        address: "t1",
        name: "Mac agent",
        status: "blocked",
        since: 10,
        message: "Approve?",
      }),
    ],
    kanban: { available: true },
  });
  const sockets: FakeSocket[] = [];
  const deadSockets: FakeSocket[] = [];

  const macFactory: SocketFactory = () => {
    const socket = installBridge(new FakeSocket(), {
      environment: MAC,
      state: macState,
      handlers: {
        "usage.get": () => ({
          at: 50,
          accounts: [
            {
              tool: "claude",
              account: "me@example.com",
              state: "ok",
              at: 50,
              limits: [{ name: "5-hour", left: 70, resets_at: 60 }],
            },
          ],
        }),
        "kanban.request": (request) => ({
          status: 200,
          body: { ok: true, saw: request.params },
        }),
      },
    });
    sockets.push(socket);
    return socket;
  };
  const deadFactory: SocketFactory = () => {
    const socket = new FakeSocket();
    deadSockets.push(socket);
    return socket;
  };

  const mac = createConnection({
    environment: { id: "mac", name: "Mac", url: "wss://mac/ws" },
    token: "mac-token",
    socketFactory: macFactory,
    clock,
    random: () => 0.5,
  });
  const dead = createConnection({
    environment: { id: "linux", name: "Linux", url: "wss://linux/ws" },
    token: "linux-token",
    socketFactory: deadFactory,
    clock,
    random: () => 0.5,
  });
  assert.equal(dead.getSnapshot().status, "connecting");

  // The live machine comes online while the dead one is still hanging.
  sockets[0].open();
  await flush();
  assert.equal(mac.getSnapshot().status, "online");
  assert.equal(dead.getSnapshot().status, "connecting");
  assert.equal(dead.getSnapshot().state, null);

  const inbox = createInbox([dead, mac]);
  const blocked = inbox.getSnapshot().sections[0].cards;
  assert.equal(blocked.length, 1);
  assert.equal(blocked[0].key, "mac:t1");
  assert.equal(blocked[0].offline, false);
  assert.deepEqual(
    inbox.getSnapshot().machines.map((machine) => [machine.id, machine.status]),
    [
      ["linux", "connecting"],
      ["mac", "online"],
    ],
  );

  const usage = createUsage([dead, mac]);
  const meters = await usage.refresh();
  assert.equal(meters.length, 1);
  assert.equal(meters[0].machines[0].id, "mac");
  assert.equal(usage.getSnapshot().meters[0].limits[0].left, 70);

  const kanban = createKanban([dead, mac]);
  assert.deepEqual(kanban.getSnapshot().environment, { id: "mac", name: "Mac" });
  const board = await kanban.request("GET", "/api/board");
  assert.deepEqual(board, {
    status: 200,
    body: { ok: true, saw: { method: "GET", path: "/api/board" } },
  });

  // The dead machine times out on its own and backs off without touching the live one.
  clock.advance(15_000);
  await flush();
  assert.equal(dead.getSnapshot().status, "offline");
  assert.equal(mac.getSnapshot().status, "online");
  assert.equal(deadSockets.length, 1);
  assert.equal(clock.nextDelay(), 250);

  const answer = await mac.request("kanban.request", { method: "GET", path: "/x" });
  assert.ok((answer as { status: number }).status === 200);
  assert.equal(inbox.getSnapshot().sections[0].cards[0].offline, false);
  assert.deepEqual(usage.getSnapshot().meters[0].machines[0].id, "mac");

  // A dead machine with a last known state keeps showing it, marked offline.
  dead.setToken("linux-token-2");
  clock.advance(250);
  await flush();
  assert.equal(deadSockets.length, 2);
  installBridge(deadSockets[1], { environment: LINUX, state: emptyState(LINUX) });
  deadSockets[1].open();
  await flush();
  assert.equal(dead.getSnapshot().status, "online");
  deadSockets[1].receive({
    event: "state",
    data: emptyState(LINUX, {
      terminals: [makeTerminal({ address: "t2", name: "Linux agent", status: "working" })],
    }),
  });
  await flush();
  assert.equal(inbox.getSnapshot().sections[2].cards[0].key, "linux:t2");

  deadSockets[1].remoteClose(1006, "lost");
  const working = inbox.getSnapshot().sections[2].cards.find((card) => card.key === "linux:t2");
  assert.ok(working);
  assert.equal(working?.offline, true);

  inbox.dispose();
  usage.dispose();
  kanban.dispose();
  mac.dispose();
  dead.dispose();
});

import test from "node:test";
import assert from "node:assert/strict";
import { RpcError, type SocketFactory } from "../client.ts";
import { createChats } from "../chats.ts";
import { createConnection } from "../connection.ts";
import type { ChatItem, EnvironmentInfo } from "../protocol.ts";
import {
  emptyState,
  fakeClock,
  FakeSocket,
  flush,
  installBridge,
  makeTerminal,
} from "../testing.ts";

const ENV: EnvironmentInfo = { id: "mac", name: "Mac", platform: "darwin", version: "1" };

function item(id: string, overrides: Partial<ChatItem> = {}): ChatItem {
  return {
    id,
    at: 1,
    kind: "assistant",
    text: id,
    ...overrides,
  };
}

test("chats merge items by id on open, events, older pages and full item loads", async () => {
  const clock = fakeClock();
  const sockets: FakeSocket[] = [];
  const chatItems: ChatItem[] = [
    item("m1", { text: "hi" }),
    item("m2", { text: "old", clipped: true }),
  ];
  const calls: { method: string; params: Record<string, unknown> }[] = [];
  const record = (request: { method: string; params?: unknown }) => {
    calls.push({
      method: request.method,
      params: (request.params ?? {}) as Record<string, unknown>,
    });
  };
  const factory: SocketFactory = () => {
    const socket = installBridge(new FakeSocket(), {
      environment: ENV,
      state: emptyState(ENV),
      handlers: {
        "chat.open": (request) => {
          record(request);
          return {
            chat: "c1",
            items: chatItems,
            more: true,
            source: { program: "claude", sessionId: "session-1" },
          };
        },
        "chat.older": (request) => {
          record(request);
          return { items: [item("m0", { text: "older" })], more: false };
        },
        "chat.item": (request) => {
          record(request);
          return { ...item("m2", { text: "full text", clipped: false }) };
        },
        "chat.close": (request) => {
          record(request);
          return {};
        },
      },
    });
    sockets.push(socket);
    return socket;
  };

  const connection = createConnection({
    environment: { id: "mac", name: "Mac", url: "wss://mac/ws" },
    token: "tok",
    socketFactory: factory,
    clock,
    random: () => 0.5,
  });
  sockets[0].open();
  await flush();
  assert.equal(connection.getSnapshot().status, "online");

  const chats = createChats([connection]);
  let notifications = 0;
  chats.subscribe(() => {
    notifications += 1;
  });
  const key = "mac:t1";
  const opened = await chats.open("mac", "t1", { limit: 20 });
  assert.equal(opened.chat, "c1");
  assert.deepEqual(opened.source, { program: "claude", sessionId: "session-1" });
  assert.equal(opened.more, true);
  assert.deepEqual(opened.items.map((entry) => entry.id), ["m1", "m2"]);
  assert.deepEqual(calls[0], {
    method: "chat.open",
    params: { terminal: "t1", limit: 20 },
  });

  // A chat event adds new items and replaces an existing item by id in place.
  const before = chats.getSnapshot();
  sockets[0].receive({
    event: "chat",
    data: {
      chat: "c1",
      items: [
        item("m2", {
          at: 2,
          kind: "tool",
          text: "updated",
          tool: {
            name: "edit",
            title: "Edited store.mjs",
            status: "ok",
            added: 3,
            removed: 1,
          },
        }),
        item("m3", { text: "new" }),
      ],
    },
  });
  const after = chats.getSnapshot();
  assert.notEqual(after, before);
  assert.ok(notifications >= 2);
  const view = after.chats[key];
  assert.deepEqual(view.items.map((entry) => entry.id), ["m1", "m2", "m3"]);
  assert.equal(view.items[1].text, "updated");
  assert.equal(view.items[1].tool?.title, "Edited store.mjs");
  assert.equal(view.items[1].tool?.added, 3);
  assert.equal(view.items[0].text, "hi");

  // Loading an older page prepends it and keeps existing items.
  const older = await chats.loadOlder(key);
  assert.deepEqual(older, { items: [item("m0", { text: "older" })], more: false });
  assert.deepEqual(calls.at(-1), {
    method: "chat.older",
    params: { chat: "c1", before: "m1" },
  });
  assert.deepEqual(
    chats.getSnapshot().chats[key].items.map((entry) => entry.id),
    ["m0", "m1", "m2", "m3"],
  );
  assert.equal(chats.getSnapshot().chats[key].more, false);

  // Loading a full item replaces the clipped one.
  await chats.loadItem(key, "m2");
  const full = chats.getSnapshot().chats[key].items.find((entry) => entry.id === "m2");
  assert.equal(full?.clipped, false);
  assert.equal(full?.text, "full text");
  assert.equal(chats.getSnapshot().chats[key].items.length, 4);

  await chats.close(key);
  assert.equal(chats.getSnapshot().chats[key], undefined);
  assert.equal(calls.at(-1)?.method, "chat.close");
  chats.dispose();
  connection.dispose();
});

test("chats reopen and merge by id after the connection reconnects", async () => {
  const clock = fakeClock();
  const sockets: FakeSocket[] = [];
  const openCalls: unknown[] = [];
  let openCount = 0;
  const factory: SocketFactory = () => {
    const socket = installBridge(new FakeSocket(), {
      environment: ENV,
      state: emptyState(ENV),
      handlers: {
        "chat.open": (request) => {
          openCount += 1;
          openCalls.push(request.params);
          if (openCount === 1) {
            return {
              chat: "c1",
              items: [item("m1", { text: "first" }), item("m2", { text: "old" })],
              more: true,
              source: { program: "claude", sessionId: "session-1" },
            };
          }
          return {
            chat: "c1",
            items: [
              item("m2", { text: "edited while offline" }),
              item("m3", { text: "arrived while offline" }),
            ],
            more: false,
            source: { program: "claude", sessionId: "session-1" },
          };
        },
      },
    });
    sockets.push(socket);
    return socket;
  };

  const connection = createConnection({
    environment: { id: "mac", name: "Mac", url: "wss://mac/ws" },
    token: "tok",
    socketFactory: factory,
    clock,
    random: () => 0.5,
  });
  sockets[0].open();
  await flush();
  const chats = createChats([connection]);
  await chats.open("mac", "t1");
  const epochBefore = connection.getSnapshot().epoch;
  assert.equal(epochBefore, 1);

  // Lose the socket, let the backoff fire, and bring the second socket up.
  sockets[0].remoteClose(1006, "lost");
  assert.equal(connection.getSnapshot().status, "offline");
  clock.advance(250);
  await flush();
  assert.equal(sockets.length, 2);
  sockets[1].open();
  await flush();

  assert.equal(connection.getSnapshot().epoch, 2);
  assert.equal(openCount, 2);
  assert.deepEqual(openCalls[1], { terminal: "t1" });
  const view = chats.getSnapshot().chats["mac:t1"];
  assert.equal(view.status, "open");
  assert.equal(view.chat, "c1");
  assert.equal(view.more, true);
  assert.deepEqual(view.items.map((entry) => entry.id), ["m1", "m2", "m3"]);
  assert.equal(view.items[1].text, "edited while offline");
  chats.dispose();
  connection.dispose();
});

test("a reconnect with no overlapping items replaces the list and more", async () => {
  const clock = fakeClock();
  const sockets: FakeSocket[] = [];
  const batches = [
    { items: [item("m1"), item("m2"), item("m3")], more: true },
    { items: [item("m3"), item("m4")], more: false },
    { items: [item("m5")], more: false },
  ];
  let openCount = 0;
  const factory: SocketFactory = () => {
    const socket = installBridge(new FakeSocket(), {
      environment: ENV,
      state: emptyState(ENV),
      handlers: {
        "chat.open": () => {
          const batch = batches[Math.min(openCount, batches.length - 1)];
          openCount += 1;
          return {
            chat: "c1",
            items: batch.items,
            more: batch.more,
            source: { program: "claude", sessionId: "session-1" },
          };
        },
      },
    });
    sockets.push(socket);
    return socket;
  };
  const connection = createConnection({
    environment: { id: "mac", name: "Mac", url: "wss://mac/ws" },
    token: "tok",
    socketFactory: factory,
    clock,
    random: () => 0.5,
  });
  sockets[0].open();
  await flush();
  const chats = createChats([connection]);
  const key = "mac:t1";
  await chats.open("mac", "t1");
  assert.deepEqual(
    chats.getSnapshot().chats[key].items.map((entry) => entry.id),
    ["m1", "m2", "m3"],
  );
  assert.equal(chats.getSnapshot().chats[key].more, true);

  // Overlap: keep the earlier items and the earlier "more".
  sockets[0].remoteClose(1006, "lost");
  clock.advance(250);
  await flush();
  sockets[1].open();
  await flush();
  assert.deepEqual(
    chats.getSnapshot().chats[key].items.map((entry) => entry.id),
    ["m1", "m2", "m3", "m4"],
  );
  assert.equal(chats.getSnapshot().chats[key].more, true);

  // Gap: replace the whole list and take the new "more".
  sockets[1].remoteClose(1006, "lost");
  clock.advance(500);
  await flush();
  sockets[2].open();
  await flush();
  assert.deepEqual(
    chats.getSnapshot().chats[key].items.map((entry) => entry.id),
    ["m5"],
  );
  assert.equal(chats.getSnapshot().chats[key].more, false);
  chats.dispose();
  connection.dispose();
});

test("a chat with no transcript yet waits and opens again when the terminal changes", async () => {
  const clock = fakeClock();
  const sockets: FakeSocket[] = [];
  const stateWith = (status: "working" | "idle", program: string, since = 0) =>
    emptyState(ENV, {
      terminals: [
        makeTerminal({
          address: "t1",
          status,
          program,
          since,
          chat: program === "codex" ? "codex" : "claude",
        }),
      ],
    });
  let openCount = 0;
  const factory: SocketFactory = () => {
    const socket = installBridge(new FakeSocket(), {
      environment: ENV,
      state: stateWith("working", "claude"),
      handlers: {
        "chat.open": () => {
          openCount += 1;
          if (openCount < 4) throw new RpcError("not_found", "No transcript yet.");
          return {
            chat: "c1",
            items: [item("m1", { text: "hello" })],
            more: false,
            source: { program: "codex", sessionId: "session-2" },
          };
        },
      },
    });
    sockets.push(socket);
    return socket;
  };
  const connection = createConnection({
    environment: { id: "mac", name: "Mac", url: "wss://mac/ws" },
    token: "tok",
    socketFactory: factory,
    clock,
    random: () => 0.5,
  });
  sockets[0].open();
  await flush();
  const chats = createChats([connection]);
  const key = "mac:t1";

  const opened = await chats.open("mac", "t1");
  assert.equal(opened.status, "waiting");
  assert.equal(opened.error, null);
  assert.equal(openCount, 1);

  // An unchanged state does not retry.
  sockets[0].receive({ event: "state", data: stateWith("working", "claude", 0) });
  await flush();
  assert.equal(openCount, 1);

  // A status time change retries even when status and program stay the same.
  sockets[0].receive({ event: "state", data: stateWith("working", "claude", 1) });
  await flush();
  assert.equal(openCount, 2);
  assert.equal(chats.getSnapshot().chats[key].status, "waiting");

  // An unchanged state with the new status time does not retry.
  sockets[0].receive({ event: "state", data: stateWith("working", "claude", 1) });
  await flush();
  assert.equal(openCount, 2);

  // A status change retries; still no transcript.
  sockets[0].receive({ event: "state", data: stateWith("idle", "claude", 1) });
  await flush();
  assert.equal(openCount, 3);
  assert.equal(chats.getSnapshot().chats[key].status, "waiting");

  // A program change retries and the chat opens.
  sockets[0].receive({ event: "state", data: stateWith("idle", "codex", 1) });
  await flush();
  assert.equal(openCount, 4);
  const view = chats.getSnapshot().chats[key];
  assert.equal(view.status, "open");
  assert.deepEqual(view.source, { program: "codex", sessionId: "session-2" });
  assert.deepEqual(view.items.map((entry) => entry.id), ["m1"]);
  chats.dispose();
  connection.dispose();
});

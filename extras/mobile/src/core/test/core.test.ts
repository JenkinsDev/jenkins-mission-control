import test from "node:test";
import assert from "node:assert/strict";
import type { SocketFactory } from "../client.ts";
import { createCore } from "../core.ts";
import type { FetchInit, FetchLike } from "../pairing.ts";
import type { EnvironmentInfo } from "../protocol.ts";
import {
  emptyState,
  fakeClock,
  fakeStorage,
  FakeSocket,
  flush,
  installBridge,
  makeTerminal,
} from "../testing.ts";

const MAC: EnvironmentInfo = { id: "mac", name: "Bridge Mac", platform: "darwin", version: "1" };
const LINUX: EnvironmentInfo = { id: "linux", name: "Linux host", platform: "linux", version: "1" };

function bridgeFor(environment: EnvironmentInfo) {
  return installBridge(new FakeSocket(), {
    environment,
    state: emptyState(environment, {
      terminals: [makeTerminal({ address: "t1", status: "working", program: "claude" })],
    }),
    handlers: {
      "terminal.open": (request) => ({
        stream: 1,
        cols: (request.params as { cols: number }).cols,
        rows: (request.params as { rows: number }).rows,
      }),
      "terminal.close": () => ({}),
    },
  });
}

test("core owns environments and connections, pairs, renames and removes machines", async () => {
  const clock = fakeClock(1_000);
  const storage = fakeStorage();
  const secrets = fakeStorage();
  const socketCalls: { url: string; headers: Record<string, string> }[] = [];
  const sockets: FakeSocket[] = [];
  const socketFactory: SocketFactory = (url, headers) => {
    socketCalls.push({ url, headers });
    const socket = bridgeFor(url.startsWith("wss://linux") ? LINUX : MAC);
    sockets.push(socket);
    return socket;
  };
  const fetchCalls: { url: string; init: FetchInit }[] = [];
  let linuxUrl = "https://linux.example";
  let linuxToken = "linux-token";
  const fetch: FetchLike = async (url, init) => {
    fetchCalls.push({ url, init });
    return {
      status: 200,
      ok: true,
      json: async () => ({
        token: linuxToken,
        environment: {
          id: "linux",
          name: "Linux host",
          platform: "linux",
          version: "1",
        },
      }),
    };
  };

  const core = createCore({ storage, secrets, socketFactory, fetch, clock, random: () => 0.5 });

  core.environments.add({
    id: "mac",
    name: "My Mac",
    url: "https://mac.example",
    token: "mac-token",
  });
  assert.deepEqual(socketCalls, [
    { url: "wss://mac.example/ws", headers: { Authorization: "Bearer mac-token" } },
  ]);
  sockets[0].open();
  await flush();
  const mac = core.connection("mac");
  assert.ok(mac);
  assert.equal(mac?.getSnapshot().status, "online");
  assert.equal(mac?.getSnapshot().environment.name, "My Mac");
  assert.equal(
    core.inbox.getSnapshot().sections[2].cards[0]?.key,
    "mac:t1",
  );
  assert.match(storage.getItem("mc.state.mac") ?? "", /t1/);

  core.environments.rename("mac", "Studio Mac");
  assert.equal(mac?.getSnapshot().environment.name, "Studio Mac");

  // Pairing a new machine adds it and stores its token in secrets.
  const link = core.pairing.parseLink(
    `missioncontrol://pair?url=${encodeURIComponent(linuxUrl)}&code=CODE1&name=Linux`,
  );
  assert.equal(link.code, "CODE1");
  const paired = await core.pairing.pair({ link: "missioncontrol://pair?url=https%3A%2F%2Flinux.example&code=CODE1&name=Linux", device: "Pixel" });
  assert.equal(paired.environment.id, "linux");
  assert.equal(paired.environment.name, "Linux host");
  assert.equal(secrets.getItem("mc.token.linux"), "linux-token");
  assert.equal(core.environments.list().length, 2);
  assert.equal(socketCalls.length, 2);
  assert.deepEqual(socketCalls[1], {
    url: "wss://linux.example/ws",
    headers: { Authorization: "Bearer linux-token" },
  });
  assert.equal(fetchCalls[0].url, "https://linux.example/pair");
  assert.deepEqual(JSON.parse(fetchCalls[0].init.body), { code: "CODE1", device: "Pixel" });
  sockets[1].open();
  await flush();
  assert.equal(core.connection("linux")?.getSnapshot().status, "online");

  // Pairing a known machine updates its url and token but keeps its name.
  core.environments.rename("linux", "My Linux");
  const oldLinux = core.connection("linux");
  linuxUrl = "https://linux-new.example";
  linuxToken = "linux-token-2";
  await core.pairing.pair({ url: linuxUrl, code: "CODE2", device: "Pixel" });
  assert.equal(secrets.getItem("mc.token.linux"), "linux-token-2");
  assert.equal(core.environments.get("linux")?.name, "My Linux");
  assert.equal(core.environments.get("linux")?.url, "https://linux-new.example");
  assert.notEqual(core.connection("linux"), oldLinux);
  assert.equal(core.connection("linux")?.url, "https://linux-new.example");
  assert.deepEqual(socketCalls[2], {
    url: "wss://linux-new.example/ws",
    headers: { Authorization: "Bearer linux-token-2" },
  });

  // Removing a machine drops its connection, token and saved State.
  core.environments.remove("mac");
  assert.equal(core.connection("mac"), null);
  assert.equal(storage.getItem("mc.state.mac"), null);
  assert.equal(secrets.getItem("mc.token.mac"), null);
  assert.deepEqual(
    core.inbox.getSnapshot().machines.map((machine) => machine.id),
    ["linux"],
  );
  core.dispose();
});

test("core resumes connections, opens terminals and disposes", async () => {
  const clock = fakeClock();
  const storage = fakeStorage();
  const secrets = fakeStorage();
  const sockets: FakeSocket[] = [];
  const socketFactory: SocketFactory = () => {
    const socket = bridgeFor(MAC);
    sockets.push(socket);
    return socket;
  };
  const fetch: FetchLike = async () => ({
    status: 500,
    json: async () => ({ error: { code: "internal", message: "no" } }),
  });
  const core = createCore({ storage, secrets, socketFactory, fetch, clock, random: () => 0.5 });
  core.environments.add({
    id: "mac",
    name: "Mac",
    url: "https://mac.example",
    token: "tok",
  });
  sockets[0].open();
  await flush();

  const hellosBefore = sockets[0].requests().filter((request) => request.method === "hello").length;
  core.resume();
  await flush();
  assert.equal(
    sockets[0].requests().filter((request) => request.method === "hello").length,
    hellosBefore + 1,
  );

  const handle = core.openTerminal("mac", {
    terminal: "t1",
    cols: 90,
    rows: 30,
    mode: "watch",
    onBytes: () => {},
  });
  await flush();
  const opened = sockets[0]
    .requests()
    .find((request) => request.method === "terminal.open");
  assert.deepEqual(opened?.params, {
    terminal: "t1",
    cols: 90,
    rows: 30,
    mode: "watch",
  });
  await handle.close();
  assert.throws(() => core.openTerminal("missing", {
    terminal: "t1",
    cols: 80,
    rows: 24,
    mode: "watch",
    onBytes: () => {},
  }), /Unknown environment/);

  core.dispose();
  clock.advance(120_000);
  await flush();
  assert.equal(sockets.length, 1);
  assert.equal(core.connection("mac"), null);
});

test("a restarted core with the machine off shows its saved agents as offline", async () => {
  const storage = fakeStorage();
  const secrets = fakeStorage();
  const clock = fakeClock(5_000);
  const sockets: FakeSocket[] = [];
  const firstCore = createCore({
    storage,
    secrets,
    socketFactory: () => {
      const socket = bridgeFor(MAC);
      sockets.push(socket);
      return socket;
    },
    fetch: async () => ({ status: 500, json: async () => ({}) }),
    clock,
    random: () => 0.5,
  });
  firstCore.environments.add({
    id: "mac",
    name: "Mac",
    url: "https://mac.example",
    token: "tok",
  });
  sockets[0].open();
  await flush();
  assert.equal(firstCore.inbox.getSnapshot().sections[2].cards[0]?.offline, false);
  firstCore.dispose();

  const deadSockets: FakeSocket[] = [];
  const secondCore = createCore({
    storage,
    secrets,
    socketFactory: () => {
      const socket = new FakeSocket();
      deadSockets.push(socket);
      return socket;
    },
    fetch: async () => ({ status: 500, json: async () => ({}) }),
    clock: fakeClock(20_000),
    random: () => 0.5,
  });
  const cards = secondCore.inbox.getSnapshot().sections[2].cards;
  assert.equal(cards.length, 1);
  assert.equal(cards[0].key, "mac:t1");
  assert.equal(cards[0].offline, true);
  assert.equal(secondCore.connection("mac")?.getSnapshot().seenAt, 5_000);
  assert.equal(deadSockets.length, 1);
  secondCore.dispose();
});

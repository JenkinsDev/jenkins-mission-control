import test from "node:test";
import assert from "node:assert/strict";
import type { SocketFactory } from "../client.ts";
import { createConnection } from "../connection.ts";
import type { EnvironmentInfo, WireRequest } from "../protocol.ts";
import { openTerminal } from "../terminals.ts";
import {
  emptyState,
  fakeClock,
  FakeSocket,
  flush,
  installBridge,
  NO_REPLY,
} from "../testing.ts";

const ENV: EnvironmentInfo = { id: "mac", name: "Mac", platform: "darwin", version: "1" };

function connectFactory(factory: SocketFactory) {
  const clock = fakeClock();
  const sockets: FakeSocket[] = [];
  const wrapped: SocketFactory = (url, headers) => {
    const socket = factory(url, headers);
    sockets.push(socket as FakeSocket);
    return socket;
  };
  const connection = createConnection({
    environment: { id: "mac", name: "Mac", url: "wss://mac/ws" },
    token: "tok",
    socketFactory: wrapped,
    clock,
    random: () => 0.5,
  });
  return { clock, sockets, connection };
}

test("openTerminal keeps bytes for a stream that arrive before the open answer", async () => {
  const opens: { request: WireRequest; socket: FakeSocket }[] = [];
  const factory: SocketFactory = () => {
    const socket = installBridge(new FakeSocket(), {
      environment: ENV,
      state: emptyState(ENV),
      handlers: {
        "terminal.open": (request, current) => {
          opens.push({ request, socket: current });
          return NO_REPLY;
        },
        "terminal.input": () => ({}),
        "terminal.resize": () => ({}),
        "terminal.close": () => ({}),
      },
    });
    return socket;
  };
  const { connection, sockets } = connectFactory(factory);
  sockets[0].open();
  await flush();

  const sizes: [number, number][] = [];
  const chunks: { bytes: number[]; reset: boolean | undefined }[] = [];
  const closed: (string | null)[] = [];
  const handle = openTerminal(connection, {
    terminal: "t1",
    cols: 80,
    rows: 24,
    mode: "watch",
    onBytes: (bytes, reset) => chunks.push({ bytes: [...bytes], reset }),
    onSize: (cols, rows) => sizes.push([cols, rows]),
    onClosed: (reason) => closed.push(reason),
  });
  await flush();
  assert.equal(opens.length, 1);
  assert.deepEqual(opens[0].request.params, {
    terminal: "t1",
    cols: 80,
    rows: 24,
    mode: "watch",
  });

  // Bytes for stream 7 arrive before the terminal.open answer.
  sockets[0].receiveBinary(7, new Uint8Array([65, 66]));
  sockets[0].receiveBinary(7, new Uint8Array([67]));
  assert.equal(chunks.length, 0);
  sockets[0].receive({
    id: opens[0].request.id,
    result: { stream: 7, cols: 80, rows: 24 },
  });
  await flush();
  assert.deepEqual(sizes, [[80, 24]]);
  assert.deepEqual(chunks, [
    { bytes: [65, 66], reset: false },
    { bytes: [67], reset: false },
  ]);

  sockets[0].receiveBinary(7, new Uint8Array([68]));
  assert.deepEqual(chunks.at(-1), { bytes: [68], reset: false });

  await handle.input("hi");
  await handle.input(new Uint8Array([0xff]));
  await handle.resize(100, 40);
  const requests = sockets[0].requests().filter((request) => request.method !== "hello" && request.method !== "state.subscribe");
  assert.deepEqual(
    requests.filter((request) => request.method === "terminal.input").map((request) => request.params),
    [
      { stream: 7, data: "aGk=" },
      { stream: 7, data: "/w==" },
    ],
  );
  assert.deepEqual(
    requests.find((request) => request.method === "terminal.resize")?.params,
    { stream: 7, cols: 100, rows: 40 },
  );

  sockets[0].receive({ event: "terminal.size", data: { stream: 7, cols: 120, rows: 50 } });
  assert.deepEqual(sizes, [
    [80, 24],
    [120, 50],
  ]);

  sockets[0].receive({ event: "terminal.closed", data: { stream: 7, reason: null } });
  assert.deepEqual(closed, [null]);
  const beforeInput = sockets[0].requests().length;
  await handle.input("ignored");
  assert.equal(sockets[0].requests().length, beforeInput);
  await handle.close();
});

test("openTerminal clears and reattaches after reconnect, and setMode reopens", async () => {
  const openLog: Record<string, unknown>[] = [];
  let nextStream = 1;
  const factory: SocketFactory = () => {
    const socket = installBridge(new FakeSocket(), {
      environment: ENV,
      state: emptyState(ENV),
      handlers: {
        "terminal.open": (request, current) => {
          openLog.push(request.params as Record<string, unknown>);
          const stream = nextStream;
          nextStream += 1;
          current.receive({
            id: request.id,
            result: {
              stream,
              cols: (request.params as { cols: number }).cols,
              rows: (request.params as { rows: number }).rows,
            },
          });
          return NO_REPLY;
        },
        "terminal.input": () => ({}),
        "terminal.resize": () => ({}),
        "terminal.close": () => ({}),
      },
    });
    return socket;
  };
  const { clock, connection, sockets } = connectFactory(factory);
  sockets[0].open();
  await flush();

  let clears = 0;
  const sizes: [number, number][] = [];
  const chunks: { bytes: number[]; reset: boolean | undefined }[] = [];
  const handle = openTerminal(connection, {
    terminal: "t1",
    cols: 80,
    rows: 24,
    mode: "watch",
    onBytes: (bytes, reset) => chunks.push({ bytes: [...bytes], reset }),
    onSize: (cols, rows) => sizes.push([cols, rows]),
    onClear: () => {
      clears += 1;
    },
  });
  await flush();
  assert.equal(openLog.length, 1);
  assert.equal(clears, 0);
  sockets[0].receiveBinary(1, new Uint8Array([1]));
  assert.deepEqual(chunks.at(-1), { bytes: [1], reset: false });

  sockets[0].remoteClose(1006, "lost");
  clock.advance(250);
  await flush();
  assert.equal(sockets.length, 2);
  sockets[1].open();
  await flush();
  assert.equal(clears, 1);
  assert.equal(openLog.length, 2);
  assert.equal(openLog[1].mode, "watch");
  sockets[1].receiveBinary(2, new Uint8Array([2]));
  sockets[1].receiveBinary(2, new Uint8Array([3]));
  assert.deepEqual(chunks.slice(-2), [
    { bytes: [2], reset: true },
    { bytes: [3], reset: false },
  ]);

  await handle.setMode("control");
  assert.equal(clears, 2);
  assert.equal(openLog.length, 3);
  assert.equal(openLog[2].mode, "control");
  const closedOld = sockets[1]
    .requests()
    .some((request) => request.method === "terminal.close" && (request.params as { stream: number }).stream === 2);
  assert.equal(closedOld, true);
  sockets[1].receiveBinary(3, new Uint8Array([4]));
  assert.deepEqual(chunks.at(-1), { bytes: [4], reset: true });

  await handle.close();
  const closedLast = sockets[1]
    .requests()
    .some((request) => request.method === "terminal.close" && (request.params as { stream: number }).stream === 3);
  assert.equal(closedLast, true);
  connection.dispose();
});

test("openTerminal closes a stream that answers after it was disposed", async () => {
  const opens: { request: WireRequest; socket: FakeSocket }[] = [];
  let cleared = 0;
  let sizes = 0;
  const factory: SocketFactory = () => {
    const socket = installBridge(new FakeSocket(), {
      environment: ENV,
      state: emptyState(ENV),
      handlers: {
        "terminal.open": (request, current) => {
          opens.push({ request, socket: current });
          return NO_REPLY;
        },
        "terminal.close": () => ({}),
      },
    });
    return socket;
  };
  const { connection, sockets } = connectFactory(factory);
  sockets[0].open();
  await flush();
  const handle = openTerminal(connection, {
    terminal: "t1",
    cols: 80,
    rows: 24,
    mode: "control",
    onBytes: () => {},
    onSize: () => {
      sizes += 1;
    },
    onClear: () => {
      cleared += 1;
    },
  });
  await flush();
  assert.equal(opens.length, 1);
  await handle.close();
  sockets[0].receive({
    id: opens[0].request.id,
    result: { stream: 9, cols: 80, rows: 24 },
  });
  await flush();
  const closeRequest = sockets[0]
    .requests()
    .find((request) => request.method === "terminal.close");
  assert.deepEqual(closeRequest?.params, { stream: 9 });
  assert.equal(sizes, 0);
  assert.equal(cleared, 0);
  connection.dispose();
});

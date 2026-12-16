import test from "node:test";
import assert from "node:assert/strict";
import { RpcError, type SocketFactory } from "../client.ts";
import { createConnection, socketUrl } from "../connection.ts";
import type { EnvironmentInfo } from "../protocol.ts";
import type { Storage } from "../storage.ts";
import {
  emptyState,
  fakeClock,
  fakeStorage,
  FakeSocket,
  flush,
  installBridge,
  makeTerminal,
  NO_REPLY,
} from "../testing.ts";

const ENV: EnvironmentInfo = { id: "mac", name: "Mac", platform: "darwin", version: "1" };

function makeConnection(
  factory: SocketFactory,
  options: {
    clock?: ReturnType<typeof fakeClock>;
    token?: string;
    environment?: { id: string; name: string; url: string };
    random?: () => number;
    storage?: Storage;
  } = {},
) {
  const clock = options.clock ?? fakeClock();
  const connection = createConnection({
    environment: options.environment ?? { id: "mac", name: "Mac", url: "wss://mac/ws" },
    token: options.token ?? "tok",
    socketFactory: factory,
    clock,
    random: options.random ?? (() => 0.5),
    storage: options.storage,
  });
  return { clock, connection };
}

test("connection handshakes, subscribes to state, and forwards events and binary frames", async () => {
  const clock = fakeClock();
  const state = emptyState(ENV, { at: 10 });
  const sockets: FakeSocket[] = [];
  const calls: { url: string; headers: Record<string, string> }[] = [];
  const factory: SocketFactory = (url, headers) => {
    calls.push({ url, headers });
    const socket = installBridge(new FakeSocket(), {
      environment: ENV,
      features: ["chats"],
      state,
      handlers: {
        echo: (request) => ({ saw: request.params }),
      },
    });
    sockets.push(socket);
    return socket;
  };

  const { connection } = makeConnection(factory, { clock });
  assert.equal(connection.id, "mac");
  assert.equal(connection.getSnapshot().status, "connecting");
  assert.deepEqual(calls, [{ url: "wss://mac/ws", headers: { Authorization: "Bearer tok" } }]);

  let notified = 0;
  connection.subscribe(() => {
    notified += 1;
  });
  sockets[0].open();
  await flush();

  const snapshot = connection.getSnapshot();
  assert.equal(snapshot.status, "online");
  assert.equal(snapshot.epoch, 1);
  assert.deepEqual(snapshot.features, ["chats"]);
  assert.equal(snapshot.environment.name, "Mac");
  assert.deepEqual(snapshot.state, state);
  assert.ok(notified > 0);
  assert.deepEqual(
    sockets[0].requests().map((request) => request.method),
    ["hello", "state.subscribe"],
  );

  const nextState = emptyState(ENV, { at: 11 });
  sockets[0].receive({ event: "state", data: nextState });
  assert.deepEqual(connection.getSnapshot().state, nextState);

  const events: [string, unknown][] = [];
  connection.onEvent((event, data) => events.push([event, data]));
  sockets[0].receive({ event: "usage", data: {} });
  assert.deepEqual(events, [["usage", {}]]);

  const frames: { stream: number; bytes: number[] }[] = [];
  connection.onBinary((stream, bytes) => frames.push({ stream, bytes: [...bytes] }));
  sockets[0].receiveBinary(5, new Uint8Array([57, 58]));
  assert.deepEqual(frames, [{ stream: 5, bytes: [57, 58] }]);

  assert.deepEqual(await connection.request("echo", { n: 2 }), { saw: { n: 2 } });
  connection.dispose();
});

test("a refused token goes to unauthorised and does not retry", async () => {
  const clock = fakeClock();
  let factoryCalls = 0;
  const factory: SocketFactory = () => {
    factoryCalls += 1;
    return Promise.reject(Object.assign(new Error("Unauthorised"), { status: 401 }));
  };
  const { connection } = makeConnection(factory, { clock });
  await flush();

  assert.equal(connection.getSnapshot().status, "unauthorised");
  assert.match(connection.getSnapshot().error ?? "", /Unauthorised/);
  await assert.rejects(connection.request("hello"), (err: unknown) => {
    assert.ok(err instanceof RpcError);
    assert.equal(err.code, "unavailable");
    return true;
  });

  clock.advance(120_000);
  await flush();
  connection.resume();
  await flush();
  assert.equal(factoryCalls, 1);
  assert.equal(clock.pending().length, 0);
  connection.dispose();
});

test("an invalid hello answer is not an auth failure and retries", async () => {
  const clock = fakeClock();
  const sockets: FakeSocket[] = [];
  const factory: SocketFactory = () => {
    const socket = new FakeSocket();
    installBridge(socket, { helloError: { code: "invalid", message: "bad request" } });
    sockets.push(socket);
    return socket;
  };
  const { connection } = makeConnection(factory, { clock });
  sockets[0].open();
  await flush();
  assert.equal(connection.getSnapshot().status, "offline");
  assert.equal(sockets.length, 1);
  clock.advance(250);
  await flush();
  assert.equal(sockets.length, 2);
  connection.dispose();
});

test("a 4401 close is an auth failure and stops", async () => {
  const clock = fakeClock();
  const sockets: FakeSocket[] = [];
  const factory: SocketFactory = () => {
    const socket = new FakeSocket();
    sockets.push(socket);
    return socket;
  };
  const { connection } = makeConnection(factory, { clock });
  sockets[0].remoteClose(4401, "token refused");
  await flush();
  assert.equal(connection.getSnapshot().status, "unauthorised");
  clock.advance(10_000);
  await flush();
  assert.equal(sockets.length, 1);
  connection.dispose();
});

test("backoff starts at 250 ms with jitter, doubles, and caps at 30 s", async () => {
  const clock = fakeClock();
  let factoryCalls = 0;
  const factory: SocketFactory = () => {
    factoryCalls += 1;
    return Promise.reject(new Error("down"));
  };
  const { connection } = makeConnection(factory, { clock, random: () => 0.5 });
  await flush();
  assert.equal(connection.getSnapshot().status, "offline");
  assert.equal(factoryCalls, 1);

  const delays: number[] = [];
  for (let i = 0; i < 8; i += 1) {
    const delay = clock.nextDelay();
    assert.ok(delay !== null);
    delays.push(delay);
    clock.advance(delay!);
    await flush();
  }
  assert.deepEqual(delays, [250, 500, 1000, 2000, 4000, 8000, 16000, 30000]);
  assert.equal(factoryCalls, 9);
  assert.ok(Math.max(...delays) <= 30_000);
  connection.dispose();

  const lowClock = fakeClock();
  const { connection: low } = makeConnection(() => Promise.reject(new Error("down")), {
    clock: lowClock,
    random: () => 0,
  });
  await flush();
  assert.equal(lowClock.nextDelay(), 188);
  low.dispose();

  const highClock = fakeClock();
  const { connection: high } = makeConnection(() => Promise.reject(new Error("down")), {
    clock: highClock,
    random: () => 1,
  });
  await flush();
  assert.equal(highClock.nextDelay(), 313);
  high.dispose();
});

test("a stable connection resets backoff and reconnects after a lost socket", async () => {
  const clock = fakeClock();
  const sockets: FakeSocket[] = [];
  const factory: SocketFactory = () => {
    const socket = installBridge(new FakeSocket());
    sockets.push(socket);
    return socket;
  };
  const { connection } = makeConnection(factory, { clock });
  sockets[0].open();
  await flush();
  assert.equal(connection.getSnapshot().status, "online");

  clock.advance(30_000);
  sockets[0].remoteClose(1006, "lost");
  assert.equal(connection.getSnapshot().status, "offline");
  assert.equal(connection.getSnapshot().epoch, 1);
  assert.equal(clock.nextDelay(), 250);
  clock.advance(250);
  assert.equal(sockets.length, 2);
  sockets[1].open();
  await flush();
  assert.equal(connection.getSnapshot().status, "online");
  assert.equal(connection.getSnapshot().epoch, 2);
  connection.dispose();
});

test("resume keeps a socket that answers the probe", async () => {
  const clock = fakeClock();
  const sockets: FakeSocket[] = [];
  const factory: SocketFactory = () => {
    const socket = installBridge(new FakeSocket());
    sockets.push(socket);
    return socket;
  };
  const { connection } = makeConnection(factory, { clock });
  sockets[0].open();
  await flush();
  const epoch = connection.getSnapshot().epoch;

  connection.resume();
  await flush();
  clock.advance(500);
  await flush();

  assert.equal(sockets.length, 1);
  assert.equal(connection.getSnapshot().status, "online");
  assert.equal(connection.getSnapshot().epoch, epoch);
  assert.equal(
    sockets[0].requests().filter((request) => request.method === "hello").length,
    2,
  );
  connection.dispose();
});

test("a silent socket after resume is replaced at 150 ms and the answer wins", async () => {
  const clock = fakeClock();
  const sockets: FakeSocket[] = [];
  const factory: SocketFactory = () => {
    const socket = installBridge(new FakeSocket(), {
      handlers: { echo: (request) => ({ saw: request.params }) },
    });
    sockets.push(socket);
    return socket;
  };
  const { connection } = makeConnection(factory, { clock });
  sockets[0].open();
  await flush();
  assert.equal(connection.getSnapshot().epoch, 1);

  // The old socket stays open but stops answering the resume probe.
  sockets[0].onSend = () => {};
  connection.resume();
  await flush();
  assert.equal(sockets[0].requests().at(-1)?.method, "hello");
  const oldSent = sockets[0].sent.length;
  clock.advance(149);
  await flush();
  assert.equal(sockets.length, 1);

  clock.advance(1);
  await flush();
  assert.equal(sockets.length, 2);
  sockets[1].open();
  await flush();

  const snapshot = connection.getSnapshot();
  assert.equal(snapshot.status, "online");
  assert.equal(snapshot.epoch, 2);
  assert.equal(sockets[0].closed, true);
  assert.equal(sockets[0].sent.length, oldSent);

  assert.deepEqual(await connection.request("echo", { n: 7 }), { saw: { n: 7 } });
  clock.advance(1_000);
  await flush();
  assert.equal(sockets.length, 2);
  connection.dispose();
});

test("the old socket may still win after the 150 ms replacement started", async () => {
  const clock = fakeClock();
  const sockets: FakeSocket[] = [];
  const factory: SocketFactory = () => {
    const socket = installBridge(new FakeSocket());
    sockets.push(socket);
    return socket;
  };
  const { connection } = makeConnection(factory, { clock });
  sockets[0].open();
  await flush();
  const epoch = connection.getSnapshot().epoch;

  sockets[0].onSend = () => {};
  connection.resume();
  clock.advance(150);
  await flush();
  assert.equal(sockets.length, 2);

  const probe = sockets[0].requests().filter((request) => request.method === "hello").at(-1);
  assert.ok(probe);
  sockets[0].receive({ id: probe!.id, result: { environment: ENV, features: [] } });
  await flush();

  assert.equal(connection.getSnapshot().status, "online");
  assert.equal(connection.getSnapshot().epoch, epoch);
  assert.equal(sockets[0].closed, false);
  assert.equal(sockets[1].closed, true);
  connection.dispose();
});

test("resume while offline connects without waiting for the backoff timer", async () => {
  const clock = fakeClock();
  let attempt = 0;
  const sockets: FakeSocket[] = [];
  const factory: SocketFactory = () => {
    attempt += 1;
    const socket = new FakeSocket();
    if (attempt > 1) installBridge(socket);
    sockets.push(socket);
    return socket;
  };
  const { connection } = makeConnection(factory, { clock });
  sockets[0].open();
  await flush();
  sockets[0].remoteClose(1006, "lost");
  assert.equal(connection.getSnapshot().status, "offline");

  connection.resume();
  await flush();
  assert.equal(sockets.length, 2);
  assert.equal(connection.getSnapshot().status, "connecting");
  sockets[1].open();
  await flush();
  assert.equal(connection.getSnapshot().status, "online");
  connection.dispose();
});

test("the user's name for a machine wins over the bridge name and setName updates it", async () => {
  const clock = fakeClock();
  const sockets: FakeSocket[] = [];
  const factory: SocketFactory = () => {
    const socket = installBridge(new FakeSocket(), {
      environment: { id: "mac", name: "Bridge hostname", platform: "darwin", version: "1" },
    });
    sockets.push(socket);
    return socket;
  };
  const { connection } = makeConnection(factory, {
    clock,
    environment: { id: "mac", name: "My Mac", url: "wss://mac/ws" },
  });
  sockets[0].open();
  await flush();
  assert.equal(connection.getSnapshot().environment.name, "My Mac");

  connection.setName("Studio Mac");
  assert.equal(connection.getSnapshot().environment.name, "Studio Mac");
  sockets[0].remoteClose(1006, "lost");
  clock.advance(250);
  await flush();
  sockets[1].open();
  await flush();
  assert.equal(connection.getSnapshot().environment.name, "Studio Mac");
  connection.dispose();
});

test("connection saves State and seenAt at most every 5 s and loads them on restart", async () => {
  const inner = fakeStorage();
  const writes: { at: number; value: string }[] = [];
  const clock = fakeClock(1_000);
  const storage: Storage = {
    getItem: (key) => inner.getItem(key),
    setItem: (key, value) => {
      writes.push({ at: clock.now(), value });
      inner.setItem(key, value);
    },
    removeItem: (key) => inner.removeItem(key),
  };
  const sockets: FakeSocket[] = [];
  const factory: SocketFactory = () => {
    const socket = installBridge(new FakeSocket(), {
      environment: ENV,
      state: emptyState(ENV, {
        at: 1,
        terminals: [makeTerminal({ address: "t1", status: "working" })],
      }),
    });
    sockets.push(socket);
    return socket;
  };
  const first = makeConnection(factory, { clock, storage }).connection;
  sockets[0].open();
  await flush();
  assert.equal(first.getSnapshot().seenAt, 1_000);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].at, 1_000);
  assert.equal(JSON.parse(writes[0].value).seenAt, 1_000);

  clock.advance(1_000);
  sockets[0].receive({
    event: "state",
    data: emptyState(ENV, {
      at: 2,
      terminals: [makeTerminal({ address: "t1", status: "blocked" })],
    }),
  });
  assert.equal(first.getSnapshot().state?.at, 2);
  assert.equal(first.getSnapshot().seenAt, 2_000);
  assert.equal(writes.length, 1);
  clock.advance(3_999);
  assert.equal(writes.length, 1);
  clock.advance(1);
  assert.equal(writes.length, 2);
  assert.equal(writes[1].at, 6_000);
  assert.equal(JSON.parse(writes[1].value).state.at, 2);
  assert.equal(JSON.parse(writes[1].value).seenAt, 2_000);
  first.dispose();

  const deadFactory: SocketFactory = () => new FakeSocket();
  const reopened = makeConnection(deadFactory, {
    clock: fakeClock(20_000),
    storage: inner,
  }).connection;
  const snapshot = reopened.getSnapshot();
  assert.equal(snapshot.status, "connecting");
  assert.equal(snapshot.state?.at, 2);
  assert.equal(snapshot.state?.terminals[0].status, "blocked");
  assert.equal(snapshot.seenAt, 2_000);
  reopened.dispose();
});

test("agent.send and agent.start get a 90 s timeout", async () => {
  for (const method of ["agent.send", "agent.start"]) {
    const clock = fakeClock();
    const sockets: FakeSocket[] = [];
    const factory: SocketFactory = () => {
      const socket = new FakeSocket();
      installBridge(socket, {
        environment: ENV,
        handlers: { [method]: () => NO_REPLY },
      });
      sockets.push(socket);
      return socket;
    };
    const { connection } = makeConnection(factory, { clock });
    sockets[0].open();
    await flush();
    let settled = false;
    const promise = connection.request(method, {});
    promise.then(
      () => {
        settled = true;
      },
      () => {
        settled = true;
      },
    );
    clock.advance(89_999);
    await flush();
    assert.equal(settled, false);
    clock.advance(1);
    await assert.rejects(promise, /timed out/i);
    connection.dispose();
  }
});

test("a machine saved by its https address opens the bridge socket", () => {
  assert.equal(socketUrl("https://mac.tail.ts.net:4318"), "wss://mac.tail.ts.net:4318/ws");
  assert.equal(socketUrl("https://mac.tail.ts.net:4318/"), "wss://mac.tail.ts.net:4318/ws");
  assert.equal(socketUrl("wss://mac/ws"), "wss://mac/ws");
});

import test from "node:test";
import assert from "node:assert/strict";
import { createClient, RpcError } from "../client.ts";
import { decodeBinaryFrame, terminalKey } from "../protocol.ts";
import type {
  AgentKeysParams,
  AgentStartResult,
  ChatSource,
  Starter,
  Terminal,
  TerminalClosedData,
  ToolInfo,
} from "../protocol.ts";
import { FakeSocket, fakeClock, flush } from "../testing.ts";

test("binary frames carry a little-endian stream id and bytes", () => {
  const frame = new Uint8Array([7, 0, 0, 0, 104, 105]);
  const decoded = decodeBinaryFrame(frame);
  assert.ok(decoded);
  assert.equal(decoded.stream, 7);
  assert.deepEqual([...decoded.bytes], [104, 105]);
  assert.equal(decodeBinaryFrame(new Uint8Array([1, 2, 3])), null);
  assert.equal(terminalKey("mac", "t7"), "mac:t7");
});

test("client sends requests with ids and params, and resolves answers", async () => {
  const socket = new FakeSocket();
  const clock = fakeClock();
  const client = createClient({ socket, clock });
  socket.onSend = (request, current) => {
    if (request.method === "echo") {
      current.receive({ id: request.id, result: { saw: request.params } });
    }
  };
  const first = client.request("echo", { value: 1 });
  const second = client.request("echo", { value: 2 });
  assert.deepEqual(
    socket.requests().map((request) => request.id),
    [1, 2],
  );
  assert.deepEqual(await first, { saw: { value: 1 } });
  assert.deepEqual(await second, { saw: { value: 2 } });
  assert.equal(clock.pending().length, 0);
});

test("client rejects RPC errors with their code and message", async () => {
  const socket = new FakeSocket();
  const clock = fakeClock();
  const client = createClient({ socket, clock });
  socket.onSend = (request, current) => {
    current.receive({
      id: request.id,
      error: { code: "not_found", message: "no such terminal" },
    });
  };
  await assert.rejects(client.request("terminal.open", { terminal: "t9" }), (err: unknown) => {
    assert.ok(err instanceof RpcError);
    assert.equal(err.code, "not_found");
    assert.equal(err.message, "no such terminal");
    return true;
  });
});

test("client times out a request on the clock and ignores a late answer", async () => {
  const socket = new FakeSocket();
  const clock = fakeClock();
  const client = createClient({ socket, clock, timeoutMs: 500 });
  let answered = false;
  socket.onSend = (request, current) => {
    clock.setTimeout(() => {
      answered = true;
      current.receive({ id: request.id, result: "late" });
    }, 600);
  };
  const promise = client.request("slow");
  clock.advance(499);
  let settled = false;
  promise.catch(() => {
    settled = true;
  });
  await flush();
  assert.equal(settled, false);

  clock.advance(1);
  await assert.rejects(promise, (err: unknown) => {
    assert.ok(err instanceof RpcError);
    assert.equal(err.code, "unavailable");
    assert.match(err.message, /timed out/i);
    return true;
  });
  clock.advance(200);
  await flush();
  assert.equal(answered, true);
});

test("a per-request timeout wins over the client default", async () => {
  const socket = new FakeSocket();
  const clock = fakeClock();
  const client = createClient({ socket, clock, timeoutMs: 5_000 });
  const promise = client.request("quick", {}, { timeoutMs: 20 });
  clock.advance(20);
  await assert.rejects(promise, /timed out/i);
});

test("client delivers events and binary frames", () => {
  const socket = new FakeSocket();
  const clock = fakeClock();
  const client = createClient({ socket, clock });
  const events: { event: string; data: unknown }[] = [];
  const frames: { stream: number; bytes: number[] }[] = [];
  client.onEvent((event, data) => events.push({ event, data }));
  client.onBinary((stream, bytes) => frames.push({ stream, bytes: [...bytes] }));

  socket.receive({ event: "state", data: { at: 3 } });
  socket.receive({ event: "ping" });
  socket.receive("not json");
  socket.receiveBinary(12, new Uint8Array([1, 2, 3]));

  assert.deepEqual(events, [
    { event: "state", data: { at: 3 } },
    { event: "ping", data: undefined },
  ]);
  assert.deepEqual(frames, [{ stream: 12, bytes: [1, 2, 3] }]);
});

test("closing the socket rejects pending requests and reports the close", async () => {
  const socket = new FakeSocket();
  const clock = fakeClock();
  const client = createClient({ socket, clock });
  const closes: (number | undefined)[] = [];
  client.onClose((info) => closes.push(info.code));
  const pending = client.request("never");
  socket.remoteClose(1006, "gone");
  await assert.rejects(pending, (err: unknown) => {
    assert.ok(err instanceof RpcError);
    assert.equal(err.code, "unavailable");
    return true;
  });
  assert.deepEqual(closes, [1006]);
  assert.equal(client.isClosed(), true);
  await assert.rejects(client.request("after"), /closed/i);
  assert.equal(clock.pending().length, 0);
});

test("client close() closes the socket without notifying onClose listeners", async () => {
  const socket = new FakeSocket();
  const clock = fakeClock();
  const client = createClient({ socket, clock });
  let closed = 0;
  client.onClose(() => {
    closed += 1;
  });
  const pending = client.request("never");
  client.close();
  await assert.rejects(pending, /closed/i);
  assert.equal(socket.closed, true);
  assert.equal(closed, 0);
});

test("protocol types carry nullable bridge fields, tool counts and start messages", () => {
  const starter: Starter = { id: "agent:claude", name: "Claude", template: null, command: ["claude"] };
  const keys: AgentKeysParams["keys"] = ["enter", "ctrl+c"];
  const started: AgentStartResult = {
    terminal: "t9",
    message: { sent: false, reason: null },
  };
  const tool: ToolInfo = {
    name: "edit",
    title: "Edited store.mjs",
    status: "ok",
    added: 4,
    removed: 2,
  };
  const source: ChatSource = { program: "claude", sessionId: null };
  const terminal: Terminal = {
    address: "t1",
    parent: null,
    space: null,
    tab: null,
    name: null,
    title: "",
    cwd: "",
    startedAt: null,
    program: null,
    template: null,
    status: null,
    since: null,
    cols: null,
    rows: null,
    chat: null,
  };
  const closed: TerminalClosedData = { stream: 1, reason: null };
  assert.equal(starter.template, null);
  assert.deepEqual(keys, ["enter", "ctrl+c"]);
  assert.deepEqual(started.message, { sent: false, reason: null });
  assert.equal(tool.added, 4);
  assert.equal(tool.removed, 2);
  assert.equal(source.sessionId, null);
  assert.equal(terminal.program, null);
  assert.equal(closed.reason, null);
});

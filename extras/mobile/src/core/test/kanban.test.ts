import test from "node:test";
import assert from "node:assert/strict";
import { RpcError } from "../client.ts";
import { createKanban } from "../kanban.ts";
import type { EnvironmentInfo } from "../protocol.ts";
import { createFakeConnection, emptyState } from "../testing.ts";

const MAC: EnvironmentInfo = { id: "mac", name: "Mac" };
const LINUX: EnvironmentInfo = { id: "linux", name: "Linux" };

test("kanban calls go to the machine that has the board", async () => {
  const linux = createFakeConnection("linux", {
    environment: LINUX,
    state: emptyState(LINUX, { kanban: { available: false } }),
  });
  const mac = createFakeConnection("mac", {
    environment: MAC,
    state: emptyState(MAC, { kanban: { available: true } }),
    epoch: 3,
  });
  linux.setRequestHandler(() => {
    throw new Error("linux must not be called");
  });
  mac.setRequestHandler((method, params) => {
    assert.equal(method, "kanban.request");
    assert.deepEqual(params, { method: "POST", path: "/cards", body: { title: "Hi" } });
    return { status: 201, body: { id: "MC-1" } };
  });

  const kanban = createKanban([linux, mac]);
  let snapshot = kanban.getSnapshot();
  assert.equal(snapshot.available, true);
  assert.deepEqual(snapshot.environment, { id: "mac", name: "Mac" });
  assert.equal(snapshot.epoch, 3);

  const response = await kanban.request("POST", "/cards", { title: "Hi" });
  assert.deepEqual(response, { status: 201, body: { id: "MC-1" } });

  let notifications = 0;
  kanban.subscribe(() => {
    notifications += 1;
  });
  mac.emit("kanban", { rev: 4 });
  snapshot = kanban.getSnapshot();
  assert.equal(snapshot.rev, 4);
  assert.equal(notifications, 1);

  mac.setEpoch(4);
  snapshot = kanban.getSnapshot();
  assert.equal(snapshot.epoch, 4);

  mac.setStatus("offline");
  snapshot = kanban.getSnapshot();
  assert.equal(snapshot.available, false);
  assert.deepEqual(snapshot.environment, { id: "mac", name: "Mac" });
  assert.equal(snapshot.rev, 4);
  assert.equal(snapshot.epoch, 4);
  await assert.rejects(kanban.request("GET", "/cards"), (err: unknown) => {
    assert.ok(err instanceof RpcError);
    assert.equal(err.code, "unavailable");
    return true;
  });
  assert.ok(notifications >= 3);
  kanban.dispose();
});

test("kanban availability follows state events and board changes", () => {
  const mac = createFakeConnection("mac", {
    environment: MAC,
    state: emptyState(MAC, { kanban: { available: false } }),
  });
  const kanban = createKanban([mac]);
  assert.equal(kanban.getSnapshot().available, false);
  assert.equal(kanban.getSnapshot().environment, null);
  assert.equal(kanban.getSnapshot().epoch, null);

  mac.setState(emptyState(MAC, { kanban: { available: true } }));
  assert.equal(kanban.getSnapshot().available, true);

  const linux = createFakeConnection("linux", {
    environment: LINUX,
    state: emptyState(LINUX, { kanban: { available: true } }),
    epoch: 2,
  });
  mac.setStatus("offline");
  kanban.setConnections([mac, linux]);
  assert.deepEqual(kanban.getSnapshot().environment, { id: "linux", name: "Linux" });
  assert.equal(kanban.getSnapshot().epoch, 2);
  assert.equal(kanban.getSnapshot().available, true);
  kanban.dispose();
});

test("each machine's board is listed and can be called by name", async () => {
  const linux = createFakeConnection("linux", {
    environment: LINUX,
    state: emptyState(LINUX, { kanban: { available: true } }),
  });
  const mac = createFakeConnection("mac", {
    environment: MAC,
    state: emptyState(MAC, { kanban: { available: true } }),
  });
  linux.setRequestHandler((_method, params) => ({ status: 200, body: { from: "linux", params } }));
  mac.setRequestHandler(() => {
    throw new Error("mac must not be called");
  });

  const kanban = createKanban([mac, linux]);
  assert.deepEqual(kanban.getSnapshot().boards, [
    { id: "mac", name: "Mac", online: true, rev: null },
    { id: "linux", name: "Linux", online: true, rev: null },
  ]);

  const response = await kanban.requestOn("linux", "GET", "/callouts?limit=50");
  assert.deepEqual(response, {
    status: 200,
    body: { from: "linux", params: { method: "GET", path: "/callouts?limit=50" } },
  });

  linux.emit("kanban", { rev: 7 });
  assert.equal(kanban.getSnapshot().boards[1].rev, 7);
  mac.emit("kanban", { rev: 7 });
  assert.equal(kanban.getSnapshot().boards[0].rev, 7);

  linux.setStatus("offline");
  assert.equal(kanban.getSnapshot().boards[1].online, false);
  await assert.rejects(kanban.requestOn("linux", "GET", "/callouts"), (err: unknown) => {
    assert.ok(err instanceof RpcError);
    assert.equal(err.code, "unavailable");
    return true;
  });
  await assert.rejects(kanban.requestOn("nowhere", "GET", "/callouts"));
});

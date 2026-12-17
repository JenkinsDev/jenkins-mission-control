import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs";
import path from "node:path";
import { createHc } from "../src/hc/index.mjs";
import { createClient } from "../src/hc/client.mjs";

const execFileAsync = promisify(execFile);
const EMPTY_LOOKUPS = {
  claude: async () => ({}),
  codex: async () => ({}),
  agy: async () => ({}),
  opencode: async () => ({}),
};

async function waitFor(fn, timeout = 8000) {
  const end = Date.now() + timeout;
  let last;
  while (Date.now() < end) {
    try {
      const value = await fn();
      if (value) return value;
    } catch (err) {
      last = err;
    }
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw last ?? new Error("timed out");
}

function coreEnv(dir, session) {
  const env = { ...process.env, HC_SESSION: session, XDG_STATE_HOME: path.join(dir, "s"), XDG_CONFIG_HOME: path.join(dir, "c") };
  delete env.XDG_RUNTIME_DIR;
  delete env.HC_SOCKET;
  return env;
}

test("watch never resizes, control resizes and gives the size back on close", async () => {
  const dir = fs.mkdtempSync("/tmp/mchc-term-");
  const session = `tr${process.pid}`;
  const env = coreEnv(dir, session);
  const socketPath = path.join(dir, "s", "herdr-core", session, `${session}.sock`);
  let hc = null;
  let raw = null;
  try {
    await execFileAsync("hc", ["server", "start", "--json"], { env });
    raw = createClient({ socketPath, log: () => {} });
    await raw.ready();
    const run = await raw.request("terminal.run", { argv: ["sh"], size: { cols: 120, rows: 40 } });
    const address = run.address;
    hc = createHc({ socketPath, sharedPath: path.join(dir, "c", "herdr-app", "shared.json"), log: () => {}, lookups: EMPTY_LOOKUPS });
    const states = [];
    const offState = hc.onState((state) => states.push(state));
    await waitFor(() => states.at(-1)?.environment?.id);
    offState();

    const watch = await hc.terminal.open({ terminal: address, cols: 40, rows: 20, mode: "watch" });
    assert.deepEqual({ cols: watch.cols, rows: watch.rows }, { cols: 120, rows: 40 });
    let info = await raw.request("terminal.get", { terminal: address });
    assert.deepEqual({ cols: info.cols, rows: info.rows }, { cols: 120, rows: 40 });
    hc.terminal.resize({ stream: watch.stream, cols: 60, rows: 30 });
    await new Promise((resolve) => setTimeout(resolve, 100));
    info = await raw.request("terminal.get", { terminal: address });
    assert.deepEqual({ cols: info.cols, rows: info.rows }, { cols: 120, rows: 40 });
    assert.throws(() => hc.terminal.input({ stream: watch.stream, data: Buffer.from("x").toString("base64") }), /watch/i);

    const desktop = await raw.request("terminal.attach", { terminal: address, cols: 120, rows: 40 });
    assert.equal(typeof desktop.channel, "number");

    const control = await hc.terminal.open({ terminal: address, cols: 44, rows: 22, mode: "control" });
    assert.deepEqual({ cols: control.cols, rows: control.rows }, { cols: 44, rows: 22 });
    info = await raw.request("terminal.get", { terminal: address });
    assert.deepEqual({ cols: info.cols, rows: info.rows }, { cols: 44, rows: 22 });

    hc.terminal.resize({ stream: control.stream, cols: 50, rows: 25 });
    await waitFor(async () => {
      const cur = await raw.request("terminal.get", { terminal: address });
      return cur.cols === 50 && cur.rows === 25;
    });

    hc.terminal.close({ stream: control.stream });
    await waitFor(async () => {
      const cur = await raw.request("terminal.get", { terminal: address });
      return cur.cols === 120 && cur.rows === 40;
    });
    hc.terminal.close({ stream: watch.stream });
    await raw.request("terminal.kill", { terminal: address });
  } finally {
    hc?.close();
    raw?.close();
    try { await execFileAsync("hc", ["server", "stop", "--json"], { env }); } catch {}
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("pause holds credit and resume delivers every byte", async () => {
  const dir = fs.mkdtempSync("/tmp/mchc-pause-");
  const session = `pa${process.pid}`;
  const env = coreEnv(dir, session);
  const socketPath = path.join(dir, "s", "herdr-core", session, `${session}.sock`);
  let hc = null;
  let raw = null;
  try {
    await execFileAsync("hc", ["server", "start", "--json"], { env });
    raw = createClient({ socketPath, log: () => {} });
    await raw.ready();
    const go = path.join(dir, "go");
    const script = `while [ ! -f '${go}' ]; do sleep 0.05; done; i=0; while [ $i -lt 100000 ]; do printf 0123456789; i=$((i+1)); done; printf ENDMARK; sleep 30`;
    const run = await raw.request("terminal.run", { argv: ["sh", "-c", script], size: { cols: 80, rows: 24 } });
    const address = run.address;
    hc = createHc({ socketPath, sharedPath: path.join(dir, "c", "herdr-app", "shared.json"), log: () => {}, lookups: EMPTY_LOOKUPS });
    const states = [];
    const offState = hc.onState((state) => states.push(state));
    await waitFor(() => states.at(-1)?.environment?.id);
    offState();
    const chunks = [];
    let streamId = null;
    hc.onTerminal((event) => {
      if (event.kind === "data" && event.stream === streamId) chunks.push(event.data);
    });
    const opened = await hc.terminal.open({ terminal: address, cols: 80, rows: 24, mode: "control" });
    streamId = opened.stream;
    hc.terminal.pause(opened.stream);
    fs.writeFileSync(go, "");
    await waitFor(() => chunks.length > 0);
    await new Promise((resolve) => setTimeout(resolve, 500));
    const pausedBytes = chunks.reduce((n, b) => n + b.length, 0);
    const pausedText = Buffer.concat(chunks).toString("utf8");
    assert.ok(pausedBytes > 0);
    assert.ok(pausedBytes < 100000 * 10, `received ${pausedBytes} bytes while paused`);
    assert.ok(pausedBytes < 400 * 1024, `paused at ${pausedBytes} bytes, not near the credit window`);
    assert.equal(pausedText.includes("ENDMARK"), false);
    hc.terminal.resume(opened.stream);
    await waitFor(() => Buffer.concat(chunks).includes("ENDMARK"), 12000);
    const allText = Buffer.concat(chunks).toString("utf8");
    assert.equal(allText.split("0123456789").length - 1, 100000);
    assert.equal(allText.includes("ENDMARK"), true);
    hc.terminal.close({ stream: opened.stream });
    await raw.request("terminal.kill", { terminal: address });
  } finally {
    hc?.close();
    raw?.close();
    try { await execFileAsync("hc", ["server", "stop", "--json"], { env }); } catch {}
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("terminal input reaches the program and exit closes the stream", async () => {
  const dir = fs.mkdtempSync("/tmp/mchc-in-");
  const session = `in${process.pid}`;
  const env = coreEnv(dir, session);
  const socketPath = path.join(dir, "s", "herdr-core", session, `${session}.sock`);
  let hc = null;
  let raw = null;
  try {
    await execFileAsync("hc", ["server", "start", "--json"], { env });
    raw = createClient({ socketPath, log: () => {} });
    await raw.ready();
    const run = await raw.request("terminal.run", { argv: ["sh"] });
    const address = run.address;
    hc = createHc({ socketPath, sharedPath: path.join(dir, "c", "herdr-app", "shared.json"), log: () => {}, lookups: EMPTY_LOOKUPS });
    const states = [];
    const offState = hc.onState((state) => states.push(state));
    await waitFor(() => states.at(-1)?.environment?.id);
    offState();
    const events = [];
    hc.onTerminal((event) => events.push(event));
    const opened = await hc.terminal.open({ terminal: address, cols: 80, rows: 24, mode: "control" });
    hc.terminal.input({ stream: opened.stream, data: Buffer.from("echo hello-terminal\nexit\n").toString("base64") });
    await waitFor(() => events.some((e) => e.kind === "closed" && e.stream === opened.stream));
    const closed = events.find((e) => e.kind === "closed" && e.stream === opened.stream);
    assert.equal(closed.reason, "exited");
    const data = Buffer.concat(events.filter((e) => e.kind === "data" && e.stream === opened.stream).map((e) => e.data)).toString("utf8");
    assert.match(data, /hello-terminal/);
  } finally {
    hc?.close();
    raw?.close();
    try { await execFileAsync("hc", ["server", "stop", "--json"], { env }); } catch {}
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

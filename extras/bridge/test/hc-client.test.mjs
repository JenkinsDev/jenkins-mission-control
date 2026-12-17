import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs";
import path from "node:path";
import { createHc } from "../src/hc/index.mjs";
import { resolveSocketPath } from "../src/hc/client.mjs";

const execFileAsync = promisify(execFile);
const EMPTY_LOOKUPS = {
  claude: async () => ({}),
  codex: async () => ({}),
  agy: async () => ({}),
  opencode: async () => ({}),
};

function coreEnv(dir, session) {
  const env = { ...process.env, HC_SESSION: session, XDG_STATE_HOME: path.join(dir, "s"), XDG_CONFIG_HOME: path.join(dir, "c") };
  delete env.XDG_RUNTIME_DIR;
  delete env.HC_SOCKET;
  return env;
}

async function startCore(env) {
  await execFileAsync("hc", ["server", "start", "--json"], { env });
}

async function stopCore(env) {
  try { await execFileAsync("hc", ["server", "stop", "--json"], { env }); } catch {}
}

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

function withEnv(values, fn) {
  const saved = {};
  for (const key of Object.keys(values)) saved[key] = process.env[key];
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  try { return fn(); } finally {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

test("socket path rules follow HC_SOCKET, config, XDG runtime and state, HC_SESSION", () => {
  const dir = fs.mkdtempSync("/tmp/mchc-path-");
  try {
    const stateHome = path.join(dir, "state");
    const configHome = path.join(dir, "config");
    const runtime = path.join(dir, "run");
    assert.equal(resolveSocketPath("/explicit/core.sock"), "/explicit/core.sock");
    withEnv({ HC_SOCKET: "/from/hc-socket.sock" }, () => {
      assert.equal(resolveSocketPath(), "/from/hc-socket.sock");
    });
    withEnv({ HC_SOCKET: undefined, XDG_STATE_HOME: stateHome, XDG_CONFIG_HOME: configHome, XDG_RUNTIME_DIR: undefined, HC_SESSION: "work" }, () => {
      assert.equal(resolveSocketPath(), path.join(stateHome, "herdr-core", "work", "work.sock"));
    });
    withEnv({ HC_SOCKET: undefined, XDG_STATE_HOME: stateHome, XDG_CONFIG_HOME: configHome, XDG_RUNTIME_DIR: runtime, HC_SESSION: "work" }, () => {
      assert.equal(resolveSocketPath(), path.join(runtime, "herdr-core", "work.sock"));
    });
    fs.mkdirSync(path.join(configHome, "herdr-core"), { recursive: true });
    fs.writeFileSync(path.join(configHome, "herdr-core", "config.toml"), 'socket = "/tmp/configured-core.sock"\n');
    withEnv({ HC_SOCKET: undefined, XDG_STATE_HOME: stateHome, XDG_CONFIG_HOME: configHome, XDG_RUNTIME_DIR: runtime, HC_SESSION: "work" }, () => {
      assert.equal(resolveSocketPath(), "/tmp/configured-core.sock");
    });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("reconnects and resubscribes after the core restarts", async () => {
  const dir = fs.mkdtempSync("/tmp/mchc-rec-");
  const session = `rec${process.pid}`;
  const env = coreEnv(dir, session);
  const socketPath = path.join(dir, "s", "herdr-core", session, `${session}.sock`);
  const hc = createHc({ socketPath, sharedPath: path.join(dir, "c", "herdr-app", "shared.json"), log: () => {}, lookups: EMPTY_LOOKUPS });
  const states = [];
  hc.onState((state) => states.push(state));
  try {
    await startCore(env);
    await waitFor(() => states.find((s) => s.environment.id));
    await stopCore(env);
    // A state sent just before the stop must not count as the reconnect.
    await new Promise((resolve) => setTimeout(resolve, 200));
    const before = states.length;
    await startCore(env);
    await waitFor(() => states.length > before, 10000);
    const state = states.at(-1);
    assert.ok(state.environment.id);
    assert.ok(state.environment.version);
    const { terminal } = await hc.agent.start({ folder: dir, command: ["sleep", "20"], name: "after-reconnect" });
    await waitFor(() => states.at(-1).terminals.some((t) => t.address === terminal));
    await hc.agent.close({ terminal });
  } finally {
    hc.close();
    await stopCore(env);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

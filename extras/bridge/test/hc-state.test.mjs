import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs";
import path from "node:path";
import { createHc } from "../src/hc/index.mjs";
import { createState } from "../src/hc/state.mjs";
import { createClient } from "../src/hc/client.mjs";

const execFileAsync = promisify(execFile);
const tick = (ms = 20) => new Promise((resolve) => setTimeout(resolve, ms));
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

test("state applies every event type and refetches documents", async () => {
  const dir = fs.mkdtempSync("/tmp/mchc-st-");
  const emptyBin = path.join(dir, "bin");
  fs.mkdirSync(emptyBin);
  const savedPath = process.env.PATH;
  process.env.PATH = emptyBin;
  const sharedPath = path.join(dir, "shared.json");
  fs.writeFileSync(sharedPath, JSON.stringify({ "space.colors": { sp1: "ansi4" } }));
  let doc = { spaces: [{ id: "sp1", name: "Main", folder: "/work", tabs: [] }] };
  let docFetches = 0;
  let connectCb = null;
  let channelHandler = null;
  const state = createState({
    sharedPath,
    client: {
      get connected() { return Boolean(connectCb); },
      request: async (method) => {
        if (method === "events.subscribe") return { seq: 10, terminals: [], channel: 7 };
        if (method === "doc.get") { docFetches++; return { value: structuredClone(doc), version: docFetches }; }
        if (method === "templates.list") return { templates: [{ name: "probe", description: "p", command: "sh -c 'sleep 30'" }] };
        throw new Error(`unexpected ${method}`);
      },
      onConnect: (fn) => { connectCb = fn; return () => {}; },
      onDisconnect: () => () => {},
      onEvent: () => () => {},
      registerChannel: (channel, handler) => {
        assert.equal(channel, 7);
        channelHandler = handler;
      },
    },
    log: () => {},
  });
  const states = [];
  const off = state.onState((s) => states.push(s));
  try {
    connectCb({ core: { id: "c1", name: "host" }, version: "0.1.23", features: [] });
    await tick();
    assert.ok(states.length >= 1);
    let current = states.at(-1);
    assert.deepEqual(current.environment, { id: "c1", name: "host", platform: process.platform, version: "0.1.23" });
    assert.equal(current.spaces[0].color, "ansi4");
    assert.deepEqual(current.starters, []);

    let seq = 10;
    const send = (msg) => {
      channelHandler.onData(Buffer.from(`${JSON.stringify(msg)}\n`));
    };
    const event = (type, terminal, data) => {
      seq++;
      send({ jsonrpc: "2.0", method: "event", params: { seq, type, terminal, data } });
    };
    const record = (address, extra = {}) => ({
      address, parent: null, labels: {}, argv: ["claude"], cwd: "/start", state: "live",
      created_ms: 1000, screen: "exact", cols: 100, rows: 30, title: "", status: null,
      status_ms: null, template: null, ...extra,
    });

    event("created", "t1", record("t1", { labels: { "herdr.space": "sp1", "herdr.tab": "tb1" } }));
    current = states.at(-1);
    let t1 = current.terminals.find((t) => t.address === "t1");
    assert.ok(t1);
    assert.equal(t1.program, "claude");
    assert.equal(t1.chat, "claude");
    assert.equal(t1.space, "sp1");

    event("status", "t1", {
      status: { state: "working", kind: null, msg: "Reading", progress: 42 },
      records: {}, reported: true, status_ms: 5000,
    });
    t1 = states.at(-1).terminals.find((t) => t.address === "t1");
    assert.equal(t1.status, "working");
    assert.equal(t1.message, "Reading");
    assert.equal(t1.progress, 42);
    assert.equal(t1.since, 5000);

    event("title", "t1", { title: "My title" });
    assert.equal(states.at(-1).terminals.find((t) => t.address === "t1").title, "My title");

    event("title", "t1", { title: "\u280b My title" });
    assert.equal(states.at(-1).terminals.find((t) => t.address === "t1").title, "My title");
    const before = states.length;
    event("title", "t1", { title: "\u2819 My title" });
    assert.equal(states.length, before, "a new spinner frame sends no state");

    event("labels", "t1", { labels: { "herdr.space": "sp2", "herdr.tab": "tb2" } });
    t1 = states.at(-1).terminals.find((t) => t.address === "t1");
    assert.equal(t1.space, "sp2");
    assert.equal(t1.tab, "tb2");

    event("size", "t1", { cols: 90, rows: 20 });
    t1 = states.at(-1).terminals.find((t) => t.address === "t1");
    assert.equal(t1.cols, 90);
    assert.equal(t1.rows, 20);

    event("foreground", "t1", { pid: 10, name: "zsh", argv: ["zsh"], cwd: "/work/dir" });
    assert.equal(states.at(-1).terminals.find((t) => t.address === "t1").cwd, "/work/dir");

    event("turn", "t1", { turn: 2, state: "done" });
    event("keep", "t1", { keep: true });
    event("lost", "t1", { reason: "signaled", exit_code: null, signal: 9, finished_ms: null });
    assert.ok(states.at(-1).terminals.some((t) => t.address === "t1"));

    event("restarted", "t1", record("t1", { title: "Restarted", cwd: "/new" }));
    t1 = states.at(-1).terminals.find((t) => t.address === "t1");
    assert.equal(t1.title, "Restarted");
    assert.equal(t1.cwd, "/new");

    event("finished", "t1", { reason: "exited", exit_code: 0, signal: null, finished_ms: 9000 });
    assert.equal(states.at(-1).terminals.some((t) => t.address === "t1"), false);

    event("created", "t2", record("t2", { argv: ["opencode"], template: "probe" }));
    assert.equal(states.at(-1).terminals.find((t) => t.address === "t2").chat, "opencode");
    event("removed", "t2", {});
    assert.equal(states.at(-1).terminals.length, 0);

    doc = { spaces: [{ id: "sp2", name: "After missed", folder: "/new", tabs: [] }] };
    send({ jsonrpc: "2.0", method: "missed", params: { seq: 30, terminals: [record("t3")] } });
    await tick();
    current = states.at(-1);
    assert.ok(current.terminals.some((t) => t.address === "t3"));
    assert.equal(current.spaces[0].id, "sp2");

    const fetchesBefore = docFetches;
    doc = { spaces: [{ id: "sp3", name: "After doc", folder: "/doc", tabs: [] }] };
    send({ jsonrpc: "2.0", method: "event", params: { seq: 31, type: "doc", data: { name: "herdr-app", version: 2 } } });
    await tick();
    assert.ok(docFetches > fetchesBefore);
    assert.equal(states.at(-1).spaces[0].id, "sp3");
  } finally {
    process.env.PATH = savedPath;
    off();
    state.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("program, chat and terminalInfo follow foreground argv, name, then argv0", async () => {
  const dir = fs.mkdtempSync("/tmp/mchc-pg-");
  const sharedPath = path.join(dir, "shared.json");
  let connectCb = null;
  let channelHandler = null;
  const state = createState({
    sharedPath,
    lookups: EMPTY_LOOKUPS,
    client: {
      get connected() { return Boolean(connectCb); },
      request: async (method) => {
        if (method === "events.subscribe") return { seq: 1, terminals: [], channel: 9 };
        if (method === "doc.get") return { value: null, version: 0 };
        if (method === "templates.list") return { templates: [] };
        throw new Error(`unexpected ${method}`);
      },
      onConnect: (fn) => { connectCb = fn; return () => {}; },
      onDisconnect: () => () => {},
      onEvent: () => () => {},
      registerChannel: (channel, handler) => { channelHandler = handler; },
    },
    log: () => {},
  });
  const states = [];
  const off = state.onState((s) => states.push(s));
  try {
    connectCb({ core: { id: "c1", name: "host" }, version: "0.1.23", features: [] });
    await tick();
    let seq = 1;
    const record = (address, extra) => ({
      address, parent: null, labels: {}, state: "live", created_ms: 1000, screen: "exact",
      cols: 100, rows: 30, title: "", status: null, status_ms: null, template: null, ...extra,
    });
    const created = (rec) => {
      seq++;
      channelHandler.onData(Buffer.from(`${JSON.stringify({
        jsonrpc: "2.0", method: "event", params: { seq, type: "created", terminal: rec.address, data: rec },
      })}\n`));
    };
    created(record("claude", {
      argv: ["/bin/zsh", "-lic", "claude"],
      pid: 1111,
      title: "Raw title",
      foreground: { pid: 111, name: "2.1.349", argv: ["/usr/local/bin/claude", "--model", "opus"], cwd: "/work/claude" },
    }));
    created(record("codex", {
      argv: ["/opt/homebrew/bin/fish", "-l", "codex", "--no-daemon"],
      foreground: { pid: 222, name: "codex", argv: ["/opt/homebrew/bin/codex", "--no-daemon"], cwd: "/work/codex" },
    }));
    created(record("opencode", {
      argv: ["/bin/sh", "-c", "opencode"],
      foreground: { pid: 333, name: "3.0.1", argv: ["/usr/local/bin/opencode"], cwd: "/work/oc" },
    }));
    created(record("fish", {
      argv: ["/bin/fish", "-l"],
      foreground: { pid: 444, name: "fish", argv: [], cwd: "/home/fish" },
    }));
    created(record("zsh", { argv: ["/bin/zsh", "-lic"], pid: 999, foreground: null }));
    created(record("version", {
      argv: ["/bin/zsh", "-lic", "claude"],
      foreground: { pid: 555, name: "2.1.349", argv: [], cwd: "/work/version" },
    }));
    created(record("node-claude", {
      status: { app: "claude-code", state: "working" },
      foreground: { pid: 556, name: "node", argv: ["/usr/local/bin/node", "/opt/claude-code/cli.js"], cwd: "/work/nc" },
    }));
    created(record("node-script", {
      foreground: { pid: 557, name: "node", argv: ["node", "/opt/bin/codex.js"], cwd: "/work/ns" },
    }));
    created(record("node-server", {
      foreground: { pid: 558, name: "node", argv: ["node", "/opt/bin/server.js"], cwd: "/work/server" },
    }));
    created(record("agy", {
      status: { app: "antigravity", state: "working" },
      foreground: { pid: 559, name: "agy", argv: ["/usr/local/bin/agy"], cwd: "/work/agy" },
    }));
    created(record("late-app", {
      foreground: { pid: 560, name: "sh", argv: ["sh", "/opt/bin/entry.js"], cwd: "/work/late" },
    }));
    const latest = states.at(-1);
    const byAddress = new Map(latest.terminals.map((t) => [t.address, t]));
    assert.equal(byAddress.get("claude").program, "claude");
    assert.equal(byAddress.get("claude").chat, "claude");
    assert.equal(byAddress.get("claude").cwd, "/work/claude");
    assert.equal(byAddress.get("codex").program, "codex");
    assert.equal(byAddress.get("codex").chat, "codex");
    assert.equal(byAddress.get("opencode").program, "opencode");
    assert.equal(byAddress.get("opencode").chat, "opencode");
    assert.equal(byAddress.get("fish").program, "fish");
    assert.equal(byAddress.get("fish").chat, null);
    assert.equal(byAddress.get("zsh").program, "zsh");
    assert.equal(byAddress.get("zsh").chat, null);
    assert.equal(byAddress.get("version").program, "2.1.349");
    assert.equal(byAddress.get("version").chat, null);
    assert.equal(byAddress.get("node-claude").program, "node");
    assert.equal(byAddress.get("node-claude").chat, "claude");
    assert.equal(byAddress.get("node-script").program, "node");
    assert.equal(byAddress.get("node-script").chat, "codex");
    assert.equal(byAddress.get("node-server").program, "node");
    assert.equal(byAddress.get("node-server").chat, null);
    assert.equal(byAddress.get("agy").program, "agy");
    assert.equal(byAddress.get("agy").chat, null);
    assert.equal(byAddress.get("late-app").chat, null);
    seq++;
    channelHandler.onData(Buffer.from(`${JSON.stringify({
      jsonrpc: "2.0", method: "event",
      params: {
        seq, type: "status", terminal: "late-app",
        data: { status: { app: "opencode", state: "working" }, records: {}, reported: true, status_ms: 2000 },
      },
    })}\n`));
    assert.equal(states.at(-1).terminals.find((t) => t.address === "late-app").chat, "opencode");

    const claudeInfo = state.terminalInfo("claude");
    assert.deepEqual(claudeInfo, {
      terminal: byAddress.get("claude"),
      pid: 111,
      cwd: "/work/claude",
      chat: "claude",
      title: "Raw title",
      startedAt: 1000,
    });
    assert.equal(state.terminalInfo("zsh").pid, 999);
    assert.equal(state.terminalInfo("fish").pid, 444);
    assert.equal(state.terminalInfo("missing"), null);
    seq++;
    channelHandler.onData(Buffer.from(`${JSON.stringify({
      jsonrpc: "2.0", method: "event",
      params: { seq, type: "finished", terminal: "claude", data: { reason: "exited", exit_code: 0, signal: null, finished_ms: 5000 } },
    })}\n`));
    assert.equal(state.terminalInfo("claude"), null);
  } finally {
    off();
    state.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("starters fill models after a lookup, cache it, and retry a failed one", async () => {
  const dir = fs.mkdtempSync("/tmp/mchc-mod-");
  const bin = path.join(dir, "bin");
  fs.mkdirSync(bin);
  for (const name of ["claude", "codex", "agy", "opencode", "gemini"]) {
    fs.writeFileSync(path.join(bin, name), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
  }
  const savedPath = process.env.PATH;
  process.env.PATH = bin;
  let connectCb = null;
  let claudeCalls = 0;
  let codexCalls = 0;
  const lookups = {
    claude: async () => { claudeCalls++; return { opus: "opus" }; },
    codex: async () => {
      codexCalls++;
      if (codexCalls === 1) throw new Error("no cache");
      return { luna: "gpt-6-luna" };
    },
    agy: async () => ({ neon: "gemini-4-neon-high" }),
    opencode: async () => ({ "deepseek-flash": "opencode-go/deepseek-v6-flash" }),
  };
  const state = createState({
    sharedPath: path.join(dir, "shared.json"),
    lookups,
    client: {
      get connected() { return Boolean(connectCb); },
      request: async (method) => {
        if (method === "events.subscribe") return { seq: 1, terminals: [] };
        if (method === "doc.get") return { value: null, version: 0 };
        throw new Error(`unexpected ${method}`);
      },
      onConnect: (fn) => { connectCb = fn; return () => {}; },
      onDisconnect: () => () => {},
      onEvent: () => () => {},
      registerChannel: () => {},
    },
    log: () => {},
  });
  const states = [];
  const off = state.onState((s) => states.push(s));
  try {
    connectCb({ core: { id: "c1", name: "host" }, version: "0.1.23", features: [] });
    await waitFor(() => states.at(-1)?.starters.find((s) => s.id === "agent:claude")?.models);
    const firstWithStarters = states.find((s) => s.starters.length === 5);
    assert.ok(firstWithStarters.starters.every((s) => !("models" in s)));
    let current = states.at(-1);
    assert.deepEqual(current.starters.find((s) => s.id === "agent:claude"), {
      id: "agent:claude", name: "Claude Code", template: null, command: ["claude"],
      models: [{ family: "opus", name: "Opus", model: "opus" }],
      pick: "opus",
    });
    assert.deepEqual(current.starters.find((s) => s.id === "agent:antigravity"), {
      id: "agent:antigravity", name: "Antigravity", template: null, command: ["agy"],
      models: [{ family: "neon", name: "Neon", model: "gemini-4-neon-high" }],
      pick: "neon",
    });
    assert.equal("models" in current.starters.find((s) => s.id === "agent:codex"), false);
    assert.equal("models" in current.starters.find((s) => s.id === "agent:gemini"), false);
    assert.deepEqual([claudeCalls, codexCalls], [1, 1]);

    connectCb({ core: { id: "c1", name: "host" }, version: "0.1.23", features: [] });
    await waitFor(() => states.at(-1)?.starters.find((s) => s.id === "agent:codex")?.models);
    current = states.at(-1);
    assert.deepEqual(current.starters.find((s) => s.id === "agent:codex"), {
      id: "agent:codex", name: "Codex", template: null, command: ["codex", "--no-daemon"],
      models: [{ family: "luna", name: "Luna", model: "gpt-6-luna" }],
      pick: "luna",
    });
    assert.deepEqual([claudeCalls, codexCalls], [1, 2]);
  } finally {
    process.env.PATH = savedPath;
    off();
    state.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("state comes from a real isolated core document and shared colours", async () => {
  const dir = fs.mkdtempSync("/tmp/mchc-stc-");
  const session = `st${process.pid}`;
  const env = coreEnv(dir, session);
  fs.mkdirSync(path.join(dir, "c", "herdr-core", "templates"), { recursive: true });
  fs.writeFileSync(
    path.join(dir, "c", "herdr-core", "templates", "probe.md"),
    "---\nname: probe\ndescription: Probe template\ncommand: sh -c 'sleep 30'\n---\nBody text\n",
  );
  const sharedPath = path.join(dir, "c", "herdr-app", "shared.json");
  fs.mkdirSync(path.dirname(sharedPath), { recursive: true });
  fs.writeFileSync(sharedPath, JSON.stringify({ "space.colors": { sp1: "ansi4" } }));
  const agentBin = path.join(dir, "agent-bin");
  fs.mkdirSync(agentBin, { recursive: true });
  for (const name of ["claude", "codex", "opencode", "gemini"]) {
    fs.writeFileSync(path.join(agentBin, name), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
  }
  const socketPath = path.join(dir, "s", "herdr-core", session, `${session}.sock`);
  let raw = null;
  let hc = null;
  let savedPath = null;
  try {
    await execFileAsync("hc", ["server", "start", "--json"], { env });
    raw = createClient({ socketPath, log: () => {} });
    await raw.ready();
    const run = await raw.request("terminal.run", {
      argv: ["sh", "-c", "sleep 20"],
      labels: { "herdr.space": "sp1", "herdr.tab": "tb1" },
      name: "worker",
    });
    const address = run.address;
    const doc = {
      spaces: [{
        id: "sp1", name: "Main", folder: dir,
        tabs: [
          { id: "tb1", name: "Work", root: { type: "row", children: [{ type: "block", content: { terminal: address } }] } },
          { id: "tb2", name: "", root: { type: "row", children: [] } },
        ],
      }],
    };
    await raw.request("doc.set", { name: "herdr-app", value: doc, version: 0 });
    savedPath = process.env.PATH;
    process.env.PATH = agentBin;
    const lookups = {
      claude: async () => ({ opus: "opus", sonnet: "sonnet", fable: "fable" }),
      codex: async () => ({ astra: "gpt-6.3-astra", luna: "gpt-6.2-luna" }),
      opencode: async () => ({ "deepseek-flash": "opencode-go/deepseek-v6-flash" }),
    };
    hc = createHc({ socketPath, sharedPath, log: () => {}, lookups });
    const states = [];
    hc.onState((state) => states.push(state));
    const state = await waitFor(() => {
      const latest = states.at(-1);
      return latest && latest.starters.length === 4 && latest.spaces.length && latest.terminals.length
        && latest.starters.every((s) => s.id !== "agent:opencode" || s.models) ? latest : null;
    });
    assert.equal(state.environment.version, "0.1.23");
    assert.ok(state.environment.id);
    const space = state.spaces[0];
    assert.equal(space.id, "sp1");
    assert.equal(space.name, "Main");
    assert.equal(space.color, "ansi4");
    assert.deepEqual(space.tabs.map((t) => ({ id: t.id, name: t.name })), [
      { id: "tb1", name: "Work" },
      { id: "tb2", name: "2" },
    ]);
    assert.deepEqual(space.tabs[0].terminals, [address]);
    assert.deepEqual(state.starters, [
      {
        id: "agent:claude", name: "Claude Code", template: null, command: ["claude"],
        models: [
          { family: "opus", name: "Opus", model: "opus" },
          { family: "sonnet", name: "Sonnet", model: "sonnet" },
          { family: "fable", name: "Fable", model: "fable" },
        ],
        pick: "opus",
      },
      {
        id: "agent:codex", name: "Codex", template: null, command: ["codex", "--no-daemon"],
        models: [
          { family: "luna", name: "Luna", model: "gpt-6.2-luna" },
          { family: "astra", name: "Astra", model: "gpt-6.3-astra" },
        ],
        pick: "astra",
      },
      {
        id: "agent:opencode", name: "OpenCode", template: null, command: ["opencode"],
        models: [{ family: "deepseek-flash", name: "DeepSeek Flash", model: "opencode-go/deepseek-v6-flash" }],
        pick: "deepseek-flash",
      },
      { id: "agent:gemini", name: "Gemini", template: null, command: ["gemini"] },
    ]);
    const term = state.terminals.find((t) => t.address === address);
    assert.ok(term);
    assert.equal(term.space, "sp1");
    assert.equal(term.tab, "tb1");
    assert.equal(term.name, "worker");
    assert.equal(term.program, "sh");
    assert.equal(term.chat, null);
    const info = hc.terminalInfo(address);
    assert.deepEqual(info, {
      terminal: term,
      pid: info.pid,
      cwd: term.cwd,
      chat: null,
      title: term.title,
      startedAt: term.startedAt,
    });
    assert.ok(Number.isInteger(info.pid) && info.pid > 0);
    assert.equal(hc.terminalInfo("missing"), null);

    await hc.tab.rename({ id: "tb1", name: "Renamed" });
    await waitFor(() => states.at(-1).spaces[0].tabs[0].name === "Renamed");
    await raw.request("terminal.kill", { terminal: address });
    await waitFor(() => hc.terminalInfo(address) === null);
  } finally {
    if (savedPath !== null) process.env.PATH = savedPath;
    hc?.close();
    raw?.close();
    try { await execFileAsync("hc", ["server", "stop", "--json"], { env }); } catch {}
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

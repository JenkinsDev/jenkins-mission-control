import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs";
import path from "node:path";
import { createHc } from "../src/hc/index.mjs";
import { createClient } from "../src/hc/client.mjs";
import { createActions } from "../src/hc/actions.mjs";

const execFileAsync = promisify(execFile);
const NAMING_LINE = 'Name this tab for the work with: herdr-app do tab.rename --id <your tab id> --name "<name>" (find your tab id with hc get $HC_TERMINAL_ID --json, labels herdr.tab).';
const EMPTY_LOOKUPS = {
  claude: async () => ({}),
  codex: async () => ({}),
  agy: async () => ({}),
  opencode: async () => ({}),
};

async function waitFor(fn, timeout = 12000) {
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

async function readyHc(hc) {
  const states = [];
  const off = hc.onState((state) => states.push(state));
  await waitFor(() => states.at(-1)?.environment?.id);
  off();
}

test("actions, document renames and folder search against an isolated core", async () => {
  const dir = fs.mkdtempSync("/tmp/mchc-act-");
  const session = `ac${process.pid}`;
  const env = coreEnv(dir, session);
  const socketPath = path.join(dir, "s", "herdr-core", session, `${session}.sock`);
  let hc = null;
  let raw = null;
  const homeDir = fs.mkdtempSync("/tmp/mchc-home-");
  const savedHome = process.env.HOME;
  const created = [];
  try {
    await execFileAsync("hc", ["server", "start", "--json"], { env });
    raw = createClient({ socketPath, log: () => {} });
    await raw.ready();
    hc = createHc({ socketPath, sharedPath: path.join(dir, "c", "herdr-app", "shared.json"), log: () => {}, lookups: EMPTY_LOOKUPS });
    await readyHc(hc);

    const hits = path.join(dir, "hits.txt");
    const shell = await raw.request("terminal.run", { argv: ["sh"] });
    created.push(shell.address);
    const sendParams = { terminal: shell.address, text: `echo hit >> '${hits}'`, clientId: "cid-1" };
    const [first, second] = await Promise.all([hc.agent.send(sendParams), hc.agent.send(sendParams)]);
    assert.deepEqual(first, second);
    await waitFor(() => fs.existsSync(hits) && fs.readFileSync(hits, "utf8").trim().length > 0);
    await new Promise((resolve) => setTimeout(resolve, 300));
    assert.equal(fs.readFileSync(hits, "utf8").trim().split("\n").length, 1);

    const upload = await hc.agent.upload({
      terminal: shell.address,
      name: "note.txt",
      data: Buffer.from("uploaded bytes").toString("base64"),
    });
    assert.match(upload.path, /note\.txt$/);
    assert.equal(fs.readFileSync(upload.path, "utf8"), "uploaded bytes");

    const started = await hc.agent.start({ folder: dir, command: ["sleep", "60"], name: "parent" });
    const parent = started.terminal;
    assert.equal(started.message, null);
    created.push(parent);
    const parentInfo = await raw.request("terminal.get", { terminal: parent });
    assert.equal(parentInfo.name, "parent");
    assert.equal(parentInfo.keep, true);
    assert.equal(parentInfo.cwd, dir);
    assert.match(parentInfo.labels["herdr.space"], /^sp[0-9a-f]{32}$/);
    assert.match(parentInfo.labels["herdr.tab"], /^tb[0-9a-f]{32}$/);
    await assert.rejects(
      () => hc.agent.start({ folder: dir, command: "no-such-template" }),
      (err) => err.code === "not_found",
    );

    const child = await raw.request("terminal.run", { argv: ["sleep", "60"], parent, labels: { "herdr.space": "spchild" } });
    created.push(child.address);
    const grandchild = await raw.request("terminal.run", { argv: ["sleep", "60"], parent: child.address });
    created.push(grandchild.address);
    await hc.agent.close({ terminal: parent });
    const gone = new Set([parent, child.address, grandchild.address]);
    await waitFor(async () => {
      const list = await raw.request("terminal.list", {});
      return list.terminals.every((t) => !gone.has(t.address));
    });
    await assert.rejects(() => raw.request("terminal.get", { terminal: parent }), (err) => err.code === "not_found");

    const base = {
      spaces: [
        { id: "s1", name: "", folder: "/a", extra: 1, tabs: [{ id: "t1", name: "", root: { type: "row", children: [] }, keep: true }] },
        { id: "s2", name: "", folder: "/b", tabs: [{ id: "t2", name: "", root: { type: "row", children: [] } }] },
      ],
    };
    await raw.request("doc.set", { name: "herdr-app", value: base, version: 0 });
    await Promise.all([
      hc.space.rename({ id: "s1", name: "One" }),
      hc.space.rename({ id: "s2", name: "Two" }),
    ]);
    let doc = await raw.request("doc.get", { name: "herdr-app" });
    assert.equal(doc.value.spaces[0].name, "One");
    assert.equal(doc.value.spaces[1].name, "Two");
    assert.equal(doc.value.spaces[0].extra, 1);
    assert.equal(doc.value.spaces[0].folder, "/a");
    assert.equal(doc.value.spaces[0].tabs[0].keep, true);
    await Promise.all([
      hc.tab.rename({ id: "t1", name: "Tab One" }),
      hc.tab.rename({ id: "t2", name: "Tab Two" }),
    ]);
    doc = await raw.request("doc.get", { name: "herdr-app" });
    assert.equal(doc.value.spaces[0].tabs[0].name, "Tab One");
    assert.equal(doc.value.spaces[1].tabs[0].name, "Tab Two");
    assert.equal(doc.value.spaces[0].name, "One");
    await assert.rejects(() => hc.space.rename({ id: "missing", name: "x" }), (err) => err.code === "not_found");
    await assert.rejects(() => hc.tab.rename({ id: "missing", name: "x" }), (err) => err.code === "not_found");

    fs.mkdirSync(path.join(homeDir, "Code", "proj-alpha", ".git"), { recursive: true });
    fs.mkdirSync(path.join(homeDir, "Documents", "proj-beta"), { recursive: true });
    fs.mkdirSync(path.join(homeDir, "other", "gamma"), { recursive: true });
    process.env.HOME = homeDir;
    const found = await hc.folders.search({ query: "proj" });
    const alpha = found.folders.find((f) => f.name === "proj-alpha");
    const beta = found.folders.find((f) => f.name === "proj-beta");
    assert.ok(alpha);
    assert.ok(beta);
    assert.equal(alpha.git, true);
    assert.equal(beta.git, false);
    assert.equal(alpha.path, path.join(homeDir, "Code", "proj-alpha"));
    assert.equal(found.folders.some((f) => f.name === "gamma"), false);
  } finally {
    process.env.HOME = savedHome;
    for (const address of created) {
      try { await raw?.request("terminal.kill", { terminal: address }); } catch {}
    }
    hc?.close();
    raw?.close();
    try { await execFileAsync("hc", ["server", "stop", "--json"], { env }); } catch {}
    fs.rmSync(dir, { recursive: true, force: true });
    fs.rmSync(homeDir, { recursive: true, force: true });
  }
});

test("agent.start reports first messages, appends the naming line, and maps template and send failures", async () => {
  const calls = [];
  let firstMessage = { sent: false, reason: "not ready" };
  let sendError = null;
  const client = {
    request: async (method, params) => {
      calls.push({ method, params });
      if (method === "templates.list") return { templates: [{ name: "probe", description: "p", command: "claude --model opus" }] };
      if (method === "terminal.run") return { address: "t9", first_message: firstMessage };
      if (method === "terminal.send") {
        if (sendError) throw sendError;
        return { status: null, started: null };
      }
      if (method === "doc.get") return { value: null, version: 0 };
      throw new Error(`unexpected ${method}`);
    },
  };
  const actions = createActions({ client, log: () => {} });
  const runs = () => calls.filter((c) => c.method === "terminal.run");
  const sends = () => calls.filter((c) => c.method === "terminal.send");

  let result = await actions.agentStart({ folder: "/tmp", command: "probe" });
  assert.deepEqual(result, { terminal: "t9", message: { sent: false, reason: "not ready" } });
  assert.deepEqual(runs().at(-1).params.argv, ["probe", NAMING_LINE]);
  assert.equal(runs().at(-1).params.labels["herdr.space"].startsWith("sp"), true);

  firstMessage = { sent: true };
  result = await actions.agentStart({ folder: "/tmp", command: "probe", message: "  hello  " });
  assert.deepEqual(result.message, { sent: true, reason: null });
  assert.deepEqual(runs().at(-1).params.argv, ["probe", `hello\n\n${NAMING_LINE}`]);

  result = await actions.agentStart({ folder: "/tmp", command: ["sh"], message: "  hello  " });
  assert.deepEqual(result, { terminal: "t9", message: { sent: true, reason: null } });
  assert.deepEqual(runs().at(-1).params.argv, ["sh"]);
  assert.deepEqual(sends().at(-1).params, { terminal: "t9", text: "hello" });

  result = await actions.agentStart({ folder: "/tmp", command: ["sh"] });
  assert.deepEqual(result, { terminal: "t9", message: null });
  assert.equal(sends().length, 1);

  sendError = new Error("blocked by test");
  sendError.code = "blocked";
  result = await actions.agentStart({ folder: "/tmp", command: ["sh"], message: "hello" });
  assert.deepEqual(result, { terminal: "t9", message: { sent: false, reason: "blocked by test" } });
});

test("agent.start applies a model only when it is one of the starter's models", async () => {
  const calls = [];
  const client = {
    request: async (method, params) => {
      calls.push({ method, params });
      if (method === "terminal.run") return { address: "t9" };
      if (method === "doc.get") return { value: null, version: 0 };
      throw new Error(`unexpected ${method}`);
    },
  };
  const starters = [
    {
      id: "agent:claude", name: "Claude Code", template: null, command: ["claude"], pick: "opus",
      models: [{ family: "opus", name: "Opus", model: "opus" }],
    },
    {
      id: "agent:codex", name: "Codex", template: null, command: ["codex", "--no-daemon"], pick: "astra",
      models: [{ family: "astra", name: "Astra", model: "gpt-6.3-astra" }],
    },
    {
      id: "agent:opencode", name: "OpenCode", template: null, command: ["opencode"], pick: "deepseek-flash",
      models: [{ family: "deepseek-flash", name: "DeepSeek Flash", model: "opencode-go/deepseek-v6-flash" }],
    },
  ];
  const actions = createActions({ client, log: () => {}, getStarters: () => starters });
  const runs = () => calls.filter((c) => c.method === "terminal.run");

  await actions.agentStart({ folder: "/tmp", command: ["claude"], model: "opus" });
  assert.deepEqual(runs().at(-1).params.argv, ["claude", "--model", "opus", NAMING_LINE]);

  await actions.agentStart({ folder: "/tmp", command: ["codex", "--no-daemon"], model: "gpt-6.3-astra" });
  assert.deepEqual(runs().at(-1).params.argv, ["codex", "--no-daemon", "-m", "gpt-6.3-astra", NAMING_LINE]);

  await actions.agentStart({ folder: "/tmp", command: ["opencode"], model: "opencode-go/deepseek-v6-flash" });
  assert.deepEqual(runs().at(-1).params.argv, [
    "env",
    `OPENCODE_CONFIG_CONTENT=${JSON.stringify({ model: "opencode-go/deepseek-v6-flash" })}`,
    "opencode", "--standalone", "--prompt", NAMING_LINE,
  ]);

  await assert.rejects(
    () => actions.agentStart({ folder: "/tmp", command: ["claude"], model: "sonnet" }),
    (err) => err.code === "invalid",
  );
  await assert.rejects(
    () => actions.agentStart({ folder: "/tmp", command: ["sh"], model: "opus" }),
    (err) => err.code === "invalid",
  );
});

test("clientId map keeps only the 500 newest", async () => {
  let sends = 0;
  const client = {
    request: async (method) => {
      if (method === "terminal.send") {
        sends++;
        return { status: null, started: null };
      }
      throw new Error(`unexpected ${method}`);
    },
  };
  const actions = createActions({ client, log: () => {} });
  for (let i = 0; i < 501; i++) {
    await actions.agentSend({ terminal: "t1", text: "hi", clientId: `c${i}` });
  }
  assert.equal(sends, 501);
  await actions.agentSend({ terminal: "t1", text: "hi", clientId: "c500" });
  assert.equal(sends, 501);
  await actions.agentSend({ terminal: "t1", text: "hi", clientId: "c0" });
  assert.equal(sends, 502);
});

test("agent.start puts chat prompts on the command line without starting a real agent", async () => {
  const dir = fs.mkdtempSync("/tmp/mchc-chat-");
  const session = `ch${process.pid}`;
  const env = coreEnv(dir, session);
  const socketPath = path.join(dir, "s", "herdr-core", session, `${session}.sock`);
  const fake = (name) => {
    const script = path.join(dir, name);
    const out = path.join(dir, `${name}.args.json`);
    fs.writeFileSync(
      script,
      `#!/usr/bin/env node\nconst fs=require("fs");fs.writeFileSync(${JSON.stringify(out)},JSON.stringify(process.argv.slice(2)));setTimeout(()=>{},60000);\n`,
      { mode: 0o755 },
    );
    return { script, out };
  };
  const claude = fake("claude");
  const codex = fake("codex");
  const opencode = fake("opencode");
  let hc = null;
  let raw = null;
  const created = [];
  try {
    await execFileAsync("hc", ["server", "start", "--json"], { env });
    raw = createClient({ socketPath, log: () => {} });
    await raw.ready();
    hc = createHc({ socketPath, sharedPath: path.join(dir, "c", "herdr-app", "shared.json"), log: () => {}, lookups: EMPTY_LOOKUPS });
    await readyHc(hc);

    const run = async (command, message) => {
      const before = created.length;
      const res = await hc.agent.start({ folder: dir, command, message });
      created.push(res.terminal);
      assert.equal(created.length, before + 1);
      const tool = { claude, codex, opencode }[command[0] ? path.basename(command[0]) : ""];
      const args = await waitFor(() => (fs.existsSync(tool.out) ? JSON.parse(fs.readFileSync(tool.out, "utf8")) : null));
      fs.rmSync(tool.out);
      return { res, args };
    };

    let out = await run([claude.script], "hello");
    assert.deepEqual(out.res.message, { sent: true, reason: null });
    assert.deepEqual(out.args, [`hello\n\n${NAMING_LINE}`]);

    out = await run([claude.script], "-leading");
    assert.deepEqual(out.args, ["--", `-leading\n\n${NAMING_LINE}`]);

    out = await run([claude.script]);
    assert.deepEqual(out.res.message, { sent: true, reason: null });
    assert.deepEqual(out.args, [NAMING_LINE]);

    out = await run([codex.script, "--no-daemon"], "-leading");
    assert.deepEqual(out.args, ["--no-daemon", "--", `-leading\n\n${NAMING_LINE}`]);

    out = await run([opencode.script], "hello");
    assert.deepEqual(out.args, ["--prompt", `hello\n\n${NAMING_LINE}`]);

    out = await run([opencode.script], "-leading");
    assert.deepEqual(out.args, [`--prompt=-leading\n\n${NAMING_LINE}`]);

    for (const address of created) await hc.agent.close({ terminal: address });
  } finally {
    hc?.close();
    raw?.close();
    try { await execFileAsync("hc", ["server", "stop", "--json"], { env }); } catch {}
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("space.create starts a login shell in a new space, then writes the name and folder once Herdr has it", async () => {
  const calls = [];
  let doc = { value: { spaces: [{ id: "old", name: "Keep", folder: "/x", tabs: [] }] }, version: 3 };
  const client = {
    request: async (method, params) => {
      calls.push({ method, params });
      if (method === "terminal.run") return { address: "t7" };
      if (method === "doc.get") return structuredClone(doc);
      if (method === "doc.set") {
        doc = { value: structuredClone(params.value), version: params.version + 1 };
        return {};
      }
      throw new Error(`unexpected ${method}`);
    },
  };
  const listeners = new Set();
  const onState = (fn) => {
    listeners.add(fn);
    return () => listeners.delete(fn);
  };
  const folder = fs.mkdtempSync("/tmp/mchc-space-");
  try {
    const actions = createActions({ client, log: () => {}, onState, adoptWaitMs: 2000 });

    const plain = await actions.spaceCreate({});
    const run = calls.find((c) => c.method === "terminal.run").params;
    assert.deepEqual(run.argv, [process.env.SHELL || "/bin/sh", "-l"]);
    assert.equal(run.cwd, (process.env.HOME || "").replace(/\/+$/, ""));
    assert.equal(run.keep, true);
    assert.deepEqual(run.labels, { "herdr.space": plain.space, "herdr.tab": plain.tab });
    assert.equal(plain.space.startsWith("sp"), true);
    assert.equal(plain.tab.startsWith("tb"), true);
    assert.deepEqual({ terminal: plain.terminal, named: plain.named }, { terminal: "t7", named: true });
    assert.equal(calls.some((c) => c.method === "doc.set"), false);

    await assert.rejects(() => actions.spaceCreate({ folder: "relative/path" }), (err) => err.code === "invalid");
    await assert.rejects(() => actions.spaceCreate({ folder: path.join(folder, "missing") }), (err) => err.code === "invalid");

    const pending = actions.spaceCreate({ name: "  Work  ", folder });
    await waitFor(() => calls.filter((c) => c.method === "terminal.run").length === 2 && listeners.size === 1);
    const id = calls.filter((c) => c.method === "terminal.run").at(-1).params.labels["herdr.space"];
    doc.value.spaces.push({ id, name: "", folder: "/elsewhere", tabs: [{ id: "tbx", name: "", root: {} }] });
    for (const fn of [...listeners]) fn({ spaces: [{ id: "old" }] });
    for (const fn of [...listeners]) fn({ spaces: [{ id: "old" }, { id }] });
    const made = await pending;
    assert.equal(made.space, id);
    assert.equal(made.named, true);
    assert.equal(listeners.size, 0);
    const written = doc.value.spaces.find((s) => s.id === id);
    assert.equal(written.name, "Work");
    assert.equal(written.folder, folder);
    assert.deepEqual(written.tabs, [{ id: "tbx", name: "", root: {} }]);
    assert.deepEqual(doc.value.spaces[0], { id: "old", name: "Keep", folder: "/x", tabs: [] });

    const slow = createActions({ client, log: () => {}, onState, adoptWaitMs: 50 });
    const sets = calls.filter((c) => c.method === "doc.set").length;
    const late = await slow.spaceCreate({ name: "Later" });
    assert.equal(late.named, false);
    assert.equal(late.terminal, "t7");
    assert.equal(listeners.size, 0);
    assert.equal(calls.filter((c) => c.method === "doc.set").length, sets);

    const blind = createActions({ client, log: () => {} });
    assert.equal((await blind.spaceCreate({ name: "No state" })).named, false);
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
});

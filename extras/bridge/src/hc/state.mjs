import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { resolveSharedPath } from "./client.mjs";
import { MODELS, CLAUDE_MODELS, parseCodexModels, parseAgyModels, parseOpencodeModels } from "../../../herdr-app/mods/hd-new/models.js";

const execFileAsync = promisify(execFile);

const CHAT_BY_PROGRAM = new Set(["claude", "codex", "opencode"]);
const CHAT_BY_APP = new Map([
  ["claude", "claude"],
  ["claude-code", "claude"],
  ["codex", "codex"],
  ["opencode", "opencode"],
  ["open-code", "opencode"],
]);
const INTERPRETERS = new Set(["node", "bun", "deno", "sh", "bash", "zsh", "fish", "python", "python3"]);

// Same order knownAgents reports for the built-in agents, with the entries
// that have a run command.
const BUILTIN_AGENTS = [
  { key: "claude", name: "Claude Code", run: ["claude"] },
  { key: "codex", name: "Codex", run: ["codex", "--no-daemon"] },
  { key: "pi", name: "Pi", run: ["pi"] },
  { key: "opencode", name: "OpenCode", run: ["opencode"] },
  { key: "cursor", name: "Cursor", run: ["agent"] },
  { key: "copilot", name: "Copilot", run: ["copilot"] },
  { key: "amp", name: "Amp", run: ["amp"] },
  { key: "gemini", name: "Gemini", run: ["gemini"] },
  { key: "grok", name: "Grok", run: ["grok"] },
  { key: "antigravity", name: "Antigravity", run: ["agy"] },
  { key: "crush", name: "Crush", run: ["crush"] },
  { key: "dsh-tui", name: "DeepSeek Harness", run: ["dsh-tui"] },
  { key: "goose", name: "goose", run: ["goose"] },
  { key: "hermes", name: "Hermes", run: ["hermes"] },
  { key: "kimi", name: "Kimi", run: ["kimi"] },
  { key: "kiro", name: "Kiro", run: ["kiro-cli"] },
  { key: "omp", name: "oh-my-pi", run: ["omp"] },
  { key: "pig", name: "PiG", run: ["pig"] },
  { key: "qoder", name: "Qoder", run: ["qodercli"] },
];

function appConfigHome() {
  if (process.env.HERDR_APP_HOME) return process.env.HERDR_APP_HOME;
  const config = process.env.XDG_CONFIG_HOME && process.env.XDG_CONFIG_HOME.startsWith("/")
    ? process.env.XDG_CONFIG_HOME
    : path.join(os.homedir(), ".config");
  return path.join(config, "herdr-app");
}

function agentDefs() {
  const defs = BUILTIN_AGENTS.map((a) => ({ key: a.key, name: a.name, run: [...a.run] }));
  try {
    const parsed = JSON.parse(fs.readFileSync(path.join(appConfigHome(), "programs.json"), "utf8"));
    const programs = parsed?.programs;
    if (!programs || typeof programs !== "object") return defs;
    for (const [key, entry] of Object.entries(programs)) {
      if (!entry || typeof entry !== "object") continue;
      const existing = defs.find((d) => d.key === key);
      if (existing) {
        if (typeof entry.name === "string" && entry.name) existing.name = entry.name;
        if ("run" in entry) existing.run = Array.isArray(entry.run) ? entry.run.map(String) : null;
      } else if (Array.isArray(entry.run) && entry.run.length) {
        defs.push({ key, name: typeof entry.name === "string" && entry.name ? entry.name : key, run: entry.run.map(String) });
      }
    }
  } catch {}
  return defs.filter((a) => Array.isArray(a.run) && a.run.length);
}

function isExecutable(file) {
  try {
    if (!fs.statSync(file).isFile()) return false;
    fs.accessSync(file, fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function onPath(run) {
  const cmd = run?.[0];
  if (!cmd) return false;
  if (cmd.includes("/") || cmd.includes("\\")) return isExecutable(cmd);
  const dirs = (process.env.PATH ?? "").split(path.delimiter).filter(Boolean);
  return dirs.some((dir) => isExecutable(path.join(dir, cmd)));
}

function baseName(value) {
  const p = (value ?? "").replace(/\\/g, "/").replace(/\/+$/, "");
  return p.split("/").pop() || p;
}

// Each tool's newest model per family on this machine: family -> model id.
const DEFAULT_LOOKUPS = {
  claude: async () => CLAUDE_MODELS,
  codex: async () => parseCodexModels(fs.readFileSync(path.join(os.homedir(), ".codex", "models_cache.json"), "utf8")),
  agy: async () => parseAgyModels((await execFileAsync("agy", ["models"], { timeout: 30000 })).stdout),
  opencode: async () => parseOpencodeModels((await execFileAsync("opencode", ["models"], { timeout: 15000 })).stdout),
};

// The models offered for `program` from the families found: { models, pick }.
function starterModels(program, found) {
  const table = MODELS[program];
  if (!table || !found) return null;
  const models = table.list
    .filter(([family]) => found[family])
    .map(([family, name]) => ({ family, name, model: found[family] }));
  if (!models.length) return null;
  const pick = models.some((m) => m.family === table.pick) ? table.pick : models[0].family;
  return { models, pick };
}

function tabTerminals(tab) {
  const out = [];
  const walk = (node) => {
    if (!node || typeof node !== "object") return;
    if (typeof node.terminal === "string") out.push(node.terminal);
    if (node.content && typeof node.content.terminal === "string") out.push(node.content.terminal);
    if (Array.isArray(node.children)) for (const child of node.children) walk(child);
    if (node.root) walk(node.root);
  };
  walk(tab?.root);
  return [...new Set(out)];
}

function buildSpaces(value, colours) {
  const raw = Array.isArray(value?.spaces) ? value.spaces : [];
  return raw.map((space) => {
    const folder = space.folder ?? "";
    const home = os.homedir().replace(/\/+$/, "");
    const cleanFolder = folder.replace(/\/+$/, "");
    const fallbackName = cleanFolder === home || !cleanFolder ? "~" : baseName(cleanFolder) || cleanFolder || "~";
    const tabs = Array.isArray(space.tabs) ? space.tabs : [];
    return {
      id: space.id,
      name: space.name || fallbackName,
      folder,
      color: colours?.[space.id] ?? null,
      tabs: tabs.map((tab, index) => ({
        id: tab.id,
        name: tab.name || String(index + 1),
        terminals: tabTerminals(tab),
      })),
    };
  });
}

function programOf(record) {
  const fgArgv0 = Array.isArray(record.foreground?.argv) ? record.foreground.argv[0] : null;
  if (fgArgv0) return baseName(fgArgv0);
  if (record.foreground?.name) return record.foreground.name;
  const argv0 = Array.isArray(record.argv) ? record.argv[0] : null;
  if (argv0) return baseName(argv0);
  return null;
}

// An agent installed as a script runs under its interpreter, so argv[0] is
// node or sh and argv[1] is the CLI entry point.
function scriptProgramOf(argv) {
  if (!Array.isArray(argv) || argv.length < 2) return null;
  if (!INTERPRETERS.has(baseName(argv[0]).toLowerCase())) return null;
  for (let i = 1; i < argv.length; i++) {
    const word = String(argv[i] ?? "");
    if (!word || word.startsWith("-")) continue;
    const name = baseName(word).toLowerCase().replace(/\.(?:c?js|mjs|ts)$/, "");
    return CHAT_BY_PROGRAM.has(name) ? name : null;
  }
  return null;
}

function chatOf(program, statusApp, foregroundArgv) {
  if (program && CHAT_BY_PROGRAM.has(program)) return program;
  const app = typeof statusApp === "string" ? statusApp.trim().toLowerCase() : "";
  const byApp = CHAT_BY_APP.get(app);
  if (byApp) return byApp;
  return scriptProgramOf(foregroundArgv);
}

// Agents animate a spinner in front of their title while they work. Each frame
// would resend the whole state, so the state carries the title from its first
// letter or digit.
function stateTitle(title) {
  return String(title ?? "").replace(/^[^\p{L}\p{N}]+/u, "");
}

function mapTerminal(record, docIndex) {
  const labels = record.labels ?? {};
  let space = labels["herdr.space"] ?? null;
  let tab = labels["herdr.tab"] ?? null;
  if (!space || !tab) {
    const found = docIndex.get(record.address);
    if (!space && found) space = found.space;
    if (!tab && found) tab = found.tab;
  }
  const program = programOf(record);
  const status = record.status ?? null;
  return {
    address: record.address,
    parent: record.parent ?? null,
    space,
    tab,
    name: record.name ?? null,
    title: stateTitle(record.title),
    cwd: record.foreground?.cwd ?? record.cwd ?? "",
    startedAt: record.created_ms ?? null,
    program,
    template: record.template ?? null,
    status: status?.state ?? null,
    statusKind: status?.kind ?? null,
    message: status?.msg ?? null,
    progress: status?.progress ?? null,
    since: record.status_ms ?? null,
    cols: record.cols ?? null,
    rows: record.rows ?? null,
    chat: chatOf(program, status?.app, record.foreground?.argv),
  };
}

function applyEvent(records, params) {
  const type = params.type;
  const data = params.data ?? {};
  const address = params.terminal ?? data.address;
  if (type === "created" || type === "restarted") {
    const record = data?.address ? data : params.record;
    if (!record?.address || String(record.address).includes("/")) return false;
    records.set(record.address, { ...record });
    return true;
  }
  if (type === "labels") {
    if (data.record?.address && !String(data.record.address).includes("/")) {
      records.set(data.record.address, { ...data.record });
    }
    const rec = address ? records.get(address) : null;
    if (!rec) return Boolean(data.record);
    rec.labels = { ...(data.labels ?? {}) };
    return true;
  }
  if (!address || String(address).includes("/")) return false;
  if (type === "removed") {
    return records.delete(address);
  }
  const rec = records.get(address);
  if (!rec) return false;
  if (type === "lost") {
    rec.reason = data.reason ?? null;
    rec.exit_code = data.exit_code ?? null;
    rec.signal = data.signal ?? null;
    rec.finished_ms = data.finished_ms ?? null;
    rec.pid = null;
    rec.foreground = null;
    return true;
  }
  if (type === "finished") {
    rec.state = "finished";
    rec.reason = data.reason ?? null;
    rec.exit_code = data.exit_code ?? null;
    rec.signal = data.signal ?? null;
    rec.finished_ms = data.finished_ms ?? null;
    rec.foreground = null;
    return true;
  }
  if (type === "keep") {
    rec.keep = Boolean(data.keep);
    return true;
  }
  if (type === "status") {
    if ("status" in data) rec.status = data.status;
    if ("records" in data) rec.records = data.records;
    if ("reported" in data) rec.reported = data.reported;
    if ("status_ms" in data) rec.status_ms = data.status_ms;
    return true;
  }
  if (type === "turn") {
    rec.turn = data.turn;
    return true;
  }
  if (type === "title") {
    rec.title = data.title ?? "";
    return true;
  }
  if (type === "size") {
    rec.cols = data.cols;
    rec.rows = data.rows;
    return true;
  }
  if (type === "foreground") {
    rec.foreground = data ?? null;
    return true;
  }
  return false;
}

export function createState({ client, sharedPath, log, lookups = {} } = {}) {
  const sharedFile = resolveSharedPath(sharedPath);
  const records = new Map();
  let docValue = null;
  let docEpoch = 0;
  let starters = [];
  const modelCache = new Map(); // program -> families found, once the lookup succeeded
  const modelPending = new Map(); // program -> lookup in flight
  let listeners = new Set();
  let current = null;
  let lastKey = null;
  let environment = {
    id: null,
    name: null,
    platform: process.platform,
    version: null,
  };
  let seq = -1;
  let subscribeEpoch = 0;
  let closed = false;
  let eventBuf = Buffer.alloc(0);

  function readColours() {
    try {
      const parsed = JSON.parse(fs.readFileSync(sharedFile, "utf8"));
      const colors = parsed?.["space.colors"];
      return colors && typeof colors === "object" ? colors : {};
    } catch {
      return {};
    }
  }

  function spacesAndIndex() {
    const spaces = buildSpaces(docValue, readColours());
    const docIndex = new Map();
    for (const space of spaces) {
      for (const tab of space.tabs) {
        for (const address of tab.terminals) {
          if (!docIndex.has(address)) docIndex.set(address, { space: space.id, tab: tab.id });
        }
      }
    }
    return { spaces, docIndex };
  }

  function buildState() {
    const { spaces, docIndex } = spacesAndIndex();
    const terminals = [];
    for (const rec of records.values()) {
      if (rec.state === "finished") continue;
      if (String(rec.address).includes("/")) continue;
      terminals.push(mapTerminal(rec, docIndex));
    }
    terminals.sort((a, b) => (a.startedAt ?? 0) - (b.startedAt ?? 0) || String(a.address).localeCompare(String(b.address)));
    return {
      at: Date.now(),
      environment: { ...environment },
      spaces,
      terminals,
      starters: starters.map((s) => ({ ...s })),
      kanban: { available: false },
    };
  }

  function changed(state) {
    const { at, ...rest } = state;
    const key = JSON.stringify(rest);
    if (key === lastKey) return false;
    lastKey = key;
    return true;
  }

  function emit(force = false) {
    if (closed) return;
    const state = buildState();
    if (!force && !changed(state)) return;
    lastKey = JSON.stringify((({ at, ...rest }) => rest)(state));
    current = state;
    for (const fn of [...listeners]) {
      try { fn(state); } catch (err) { log?.(`state listener failed: ${err.message}`); }
    }
  }

  function rebuild() {
    if (!current) return;
    emit(false);
  }

  async function fetchDoc() {
    const epoch = ++docEpoch;
    if (!client.connected) return;
    try {
      const res = await client.request("doc.get", { name: "herdr-app" });
      if (closed || epoch !== docEpoch) return;
      docValue = res?.value ?? null;
      emit(false);
    } catch (err) {
      if (err.code !== "unavailable") log?.(`hc doc.get failed: ${err.message}`);
    }
  }

  function startLookup(program) {
    if (modelCache.has(program) || modelPending.has(program)) return;
    const run = lookups[program] ?? DEFAULT_LOOKUPS[program];
    if (!run) return;
    const pending = Promise.resolve()
      .then(() => run())
      .then((value) => {
        modelPending.delete(program);
        const found = value && typeof value === "object" ? value : {};
        modelCache.set(program, found);
        const applied = starterModels(program, found);
        if (!applied) return;
        let changedAny = false;
        starters = starters.map((s) => {
          if (baseName(s.command?.[0]) !== program) return s;
          changedAny = true;
          return { ...s, models: applied.models, pick: applied.pick };
        });
        if (changedAny) emit(false);
      })
      .catch((err) => {
        modelPending.delete(program);
        log?.(`hc models lookup (${program}) failed: ${err.message}`);
      });
    modelPending.set(program, pending);
  }

  async function fetchStarters() {
    if (!client.connected) return;
    const installed = [];
    const programs = new Set();
    for (const a of agentDefs().filter((x) => onPath(x.run))) {
      const program = baseName(a.run[0]);
      const starter = {
        id: `agent:${a.key}`,
        name: a.name,
        template: null,
        command: [...a.run],
      };
      const found = modelCache.get(program);
      if (found) {
        const applied = starterModels(program, found);
        if (applied) {
          starter.models = applied.models;
          starter.pick = applied.pick;
        }
      }
      installed.push(starter);
      if (MODELS[program]) programs.add(program);
    }
    starters = installed;
    emit(false);
    for (const program of programs) startLookup(program);
  }

  function setSnapshot(terminals) {
    records.clear();
    for (const rec of terminals ?? []) {
      if (!rec?.address || String(rec.address).includes("/")) continue;
      if (rec.state === "finished") continue;
      records.set(rec.address, { ...rec });
    }
  }

  function handleNotification(msg) {
    if (!msg || msg.method !== "event") return;
    const params = msg.params ?? {};
    if (params.seq != null) {
      if (params.seq <= seq) return;
      seq = params.seq;
    }
    if (params.machine) return;
    if (params.type === "doc") {
      if (params.data?.name === "herdr-app") fetchDoc();
      return;
    }
    const changedRecords = applyEvent(records, params);
    if (changedRecords) emit(false);
  }

  function handleMissed(params) {
    if (params?.seq != null) {
      if (params.seq < seq) return;
      seq = params.seq;
    }
    if (Array.isArray(params?.terminals)) setSnapshot(params.terminals);
    fetchDoc();
    emit(false);
  }

  function parseEventLines(chunk) {
    eventBuf = eventBuf.length ? Buffer.concat([eventBuf, chunk]) : chunk;
    for (;;) {
      const nl = eventBuf.indexOf(10);
      if (nl < 0) break;
      const line = eventBuf.subarray(0, nl).toString("utf8").trim();
      eventBuf = eventBuf.subarray(nl + 1);
      if (!line) continue;
      let msg;
      try { msg = JSON.parse(line); } catch { continue; }
      dispatchNotification(msg);
    }
  }

  function dispatchNotification(msg) {
    if (!msg) return;
    if (msg.method === "event") handleNotification(msg);
    else if (msg.method === "missed") handleMissed(msg.params ?? {});
  }

  async function subscribe() {
    const epoch = ++subscribeEpoch;
    eventBuf = Buffer.alloc(0);
    try {
      const res = await client.request("events.subscribe", {});
      if (closed || epoch !== subscribeEpoch || !client.connected) return;
      seq = typeof res.seq === "number" ? res.seq : -1;
      if (typeof res.channel === "number") {
        client.registerChannel(res.channel, {
          onData: (chunk) => parseEventLines(chunk),
          onClose: () => {},
        });
      }
      setSnapshot(res.terminals ?? []);
      emit(true);
      await fetchDoc();
      await fetchStarters();
    } catch (err) {
      if (err.code !== "unavailable") log?.(`hc events.subscribe failed: ${err.message}`);
    }
  }

  client.onConnect((hello) => {
    environment = {
      id: hello?.core?.id ?? null,
      name: hello?.core?.name ?? null,
      platform: process.platform,
      version: hello?.version ?? null,
    };
    subscribe();
  });

  client.onDisconnect(() => {
    eventBuf = Buffer.alloc(0);
  });

  client.onEvent((msg) => dispatchNotification(msg));

  fs.watchFile(sharedFile, { interval: 500 }, () => rebuild());

  function terminalInfo(address) {
    if (!address) return null;
    const rec = records.get(address);
    if (!rec || rec.state === "finished" || String(rec.address).includes("/")) return null;
    const { docIndex } = spacesAndIndex();
    const terminal = mapTerminal(rec, docIndex);
    const pid = rec.foreground?.pid ?? rec.pid ?? null;
    return {
      terminal,
      pid,
      cwd: terminal.cwd,
      chat: terminal.chat,
      title: rec.title ?? "",
      startedAt: rec.created_ms ?? null,
    };
  }

  return {
    terminalInfo,
    starters() {
      return starters.map((s) => ({ ...s }));
    },
    onState(fn) {
      listeners.add(fn);
      if (current) {
        try { fn(current); } catch (err) { log?.(`state listener failed: ${err.message}`); }
      }
      return () => listeners.delete(fn);
    },
    close() {
      closed = true;
      subscribeEpoch++;
      fs.unwatchFile(sharedFile);
      listeners.clear();
      records.clear();
    },
  };
}

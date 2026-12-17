import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { spawn } from "node:child_process";
import { HcError } from "./client.mjs";
import { withModel } from "../../../herdr-app/mods/hd-new/models.js";

const NAMING_LINE = 'Name this tab for the work with: herdr-app do tab.rename --id <your tab id> --name "<name>" (find your tab id with hc get $HC_TERMINAL_ID --json, labels herdr.tab).';
const CHAT_KINDS = new Set(["claude", "codex", "opencode"]);

function commandName(argv) {
  let i = 0;
  while (i < argv.length) {
    const base = baseName(argv[i]).toLowerCase().replace(/\.exe$/, "");
    if (base === "env" || base === "command" || base === "exec") {
      i++;
      while (i < argv.length && (argv[i].startsWith("-") || /^[A-Za-z_][A-Za-z0-9_]*=/.test(argv[i]))) i++;
      continue;
    }
    return base;
  }
  return "";
}

function chatKindOf(argv) {
  const name = commandName(argv);
  return CHAT_KINDS.has(name) ? name : null;
}

function withChatPrompt(argv, kind, task) {
  const out = [...argv];
  if (kind === "opencode") {
    if (task.startsWith("-")) out.push(`--prompt=${task}`);
    else out.push("--prompt", task);
    return out;
  }
  if (task.startsWith("-")) out.push("--", task);
  else out.push(task);
  return out;
}

function firstMessageResult(firstMessage) {
  const sent = Boolean(firstMessage?.sent);
  return { sent, reason: sent ? null : firstMessage?.reason ?? null };
}

function homeDir() {
  return (process.env.HOME || os.homedir()).replace(/\/+$/, "");
}

function baseName(value) {
  const p = (value ?? "").replace(/\\/g, "/").replace(/\/+$/, "");
  return p.split("/").pop() || p;
}

function normPath(value) {
  return (value ?? "").replace(/\\/g, "/").replace(/\/+$/, "");
}

function findDirs(root) {
  return new Promise((resolve) => {
    const lines = [];
    let buf = "";
    let done = false;
    let cp;
    try {
      cp = spawn("find", [root, "-maxdepth", "3", "-type", "d"], { stdio: ["ignore", "pipe", "ignore"] });
    } catch {
      resolve(lines);
      return;
    }
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(lines);
    };
    const timer = setTimeout(() => {
      done = true;
      try { cp.kill(); } catch {}
      resolve(lines);
    }, 15000);
    cp.stdout.on("data", (chunk) => {
      if (done) return;
      buf += chunk.toString("utf8");
      for (;;) {
        const i = buf.indexOf("\n");
        if (i < 0) break;
        const line = buf.slice(0, i);
        buf = buf.slice(i + 1);
        if (!line) continue;
        lines.push(line);
        if (lines.length >= 12000) {
          done = true;
          clearTimeout(timer);
          try { cp.kill(); } catch {}
          resolve(lines);
          return;
        }
      }
    });
    cp.on("error", finish);
    cp.on("close", () => {
      if (done) return;
      if (buf) lines.push(buf);
      finish();
    });
  });
}

function newId(prefix) {
  return prefix + crypto.randomBytes(16).toString("hex");
}

async function readDoc(client) {
  const res = await client.request("doc.get", { name: "herdr-app" });
  return { value: res?.value ?? null, version: res?.version ?? 0 };
}

async function mutateDoc(client, mutate) {
  for (let attempt = 0; attempt < 25; attempt++) {
    const doc = await readDoc(client);
    const value = doc.value && typeof doc.value === "object" ? doc.value : { spaces: [] };
    if (!mutate(value)) throw new HcError("not found", "not_found");
    try {
      await client.request("doc.set", { name: "herdr-app", value, version: doc.version });
      return {};
    } catch (err) {
      if (err.code === "conflict") continue;
      throw err;
    }
  }
  throw new HcError("document write conflict", "conflict");
}

// Resolves true once a state lists the space, or false after `ms`.
function waitForSpace(onState, id, ms) {
  if (!onState) return Promise.resolve(false);
  return new Promise((resolve) => {
    let done = false;
    let off = null;
    const finish = (found) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      off?.();
      resolve(found);
    };
    const timer = setTimeout(() => finish(false), ms);
    off = onState((state) => {
      if ((state?.spaces ?? []).some((s) => s && s.id === id)) finish(true);
    });
    if (done) off();
  });
}

export function createActions({ client, log, getStarters = () => [], onState = null, adoptWaitMs = 5000 } = {}) {
  const sent = new Map();

  async function agentSend({ terminal, text, files, clientId } = {}) {
    if (!terminal) throw new HcError("terminal is required", "invalid");
    if (!clientId) throw new HcError("clientId is required", "invalid");
    const key = String(clientId);
    if (sent.has(key)) {
      const existing = sent.get(key);
      sent.delete(key);
      sent.set(key, existing);
      return existing;
    }
    const run = (async () => {
      const parts = [];
      if (typeof text === "string" && text.length) parts.push(text);
      for (const file of files ?? []) {
        if (typeof file === "string" && file.length) parts.push(file);
      }
      const body = parts.join("\n");
      const res = await client.request("terminal.send", { terminal, text: body });
      return { status: res?.status ?? null, started: res?.started ?? null };
    })();
    if (sent.size >= 500) sent.delete(sent.keys().next().value);
    sent.set(key, run);
    try {
      return await run;
    } catch (err) {
      sent.delete(key);
      throw err;
    }
  }

  async function agentKeys({ terminal, keys } = {}) {
    await client.request("terminal.keys", { terminal, keys: keys ?? [] });
    return {};
  }

  async function agentInterrupt({ terminal } = {}) {
    const res = await client.request("terminal.interrupt", { terminal });
    return { outcome: res?.outcome ?? null };
  }

  async function agentUpload({ terminal, name, data } = {}) {
    const res = await client.request("terminal.put", { terminal, name, data });
    return { path: res.path };
  }

  async function agentClose({ terminal } = {}) {
    const target = await client.request("terminal.get", { terminal });
    const address = target.address;
    const list = await client.request("terminal.list", {});
    const all = (list?.terminals ?? []).filter((t) => !String(t.address).includes("/"));
    const children = new Map();
    for (const t of all) {
      if (!t.parent) continue;
      if (!children.has(t.parent)) children.set(t.parent, []);
      children.get(t.parent).push(t.address);
    }
    const descendants = [];
    const seen = new Set([address]);
    const queue = [address];
    while (queue.length) {
      const current = queue.shift();
      for (const kid of children.get(current) ?? []) {
        if (seen.has(kid)) continue;
        seen.add(kid);
        descendants.push(kid);
        queue.push(kid);
      }
    }
    const order = [...descendants.reverse(), address];
    for (const item of order) {
      try {
        await client.request("terminal.kill", { terminal: item });
      } catch (err) {
        if (item === address && err.code !== "not_found") throw err;
      }
      try {
        await client.request("terminal.rm", { terminal: item });
      } catch {}
    }
    return {};
  }

  async function agentStart({ space, folder, command, model, message, name } = {}) {
    const hasModel = model !== undefined && model !== null;
    const isTemplate = typeof command === "string" && command.length > 0;
    let baseArgv = null;
    let kind = null;
    if (Array.isArray(command)) {
      baseArgv = command.map(String);
      if (!baseArgv.length) throw new HcError("command must not be empty", "invalid");
      kind = chatKindOf(baseArgv);
    } else if (isTemplate) {
      const templates = await client.request("templates.list", {});
      const found = (templates?.templates ?? []).find((t) => t && t.name === command && !t.error);
      if (!found) throw new HcError(`no template ${command}`, "not_found");
    } else {
      throw new HcError("command must be an argv array or a template name", "invalid");
    }
    if (hasModel) {
      if (!baseArgv) throw new HcError("model applies only to an argv command", "invalid");
      const starter = getStarters().find(
        (s) => s && s.template == null && Array.isArray(s.command)
          && s.command.length === baseArgv.length
          && s.command.every((part, i) => part === baseArgv[i]),
      );
      const models = Array.isArray(starter?.models) ? starter.models : [];
      if (typeof model !== "string" || !models.some((m) => m && m.model === model)) {
        throw new HcError(`unknown model ${model}`, "invalid");
      }
      baseArgv = withModel(baseName(baseArgv[0]), baseArgv, model);
    }
    const trimmed = message == null ? "" : String(message).trim();
    const naming = isTemplate || Boolean(kind);
    const task = naming ? (trimmed ? `${trimmed}\n\n${NAMING_LINE}` : NAMING_LINE) : null;
    let argv;
    if (isTemplate) argv = [command, task];
    else if (kind) argv = withChatPrompt(baseArgv, kind, task);
    else argv = baseArgv;

    const spaceId = space || newId("sp");
    const tabId = newId("tb");
    let cwd = folder;
    if (!cwd) {
      try {
        const doc = await readDoc(client);
        const found = (doc.value?.spaces ?? []).find((s) => s.id === spaceId);
        if (found?.folder) cwd = found.folder;
      } catch {}
    }
    if (!cwd) cwd = homeDir();
    const labels = { "herdr.space": spaceId, "herdr.tab": tabId };
    const params = { argv, cwd, labels, keep: true };
    if (name != null && String(name).length) params.name = String(name);
    const res = await client.request("terminal.run", params);
    const address = res.address;
    let messageResult = null;
    if (isTemplate) {
      messageResult = firstMessageResult(res?.first_message);
    } else if (kind) {
      messageResult = { sent: true, reason: null };
    } else if (trimmed) {
      try {
        await client.request("terminal.send", { terminal: address, text: trimmed });
        messageResult = { sent: true, reason: null };
      } catch (err) {
        log?.(`hc message not sent: ${err.message}`);
        messageResult = { sent: false, reason: err?.message ?? err?.code ?? "send failed" };
      }
    }
    return { terminal: address, message: messageResult };
  }

  async function spaceRename({ id, name } = {}) {
    if (!id) throw new HcError("id is required", "invalid");
    return mutateDoc(client, (doc) => {
      const spaces = Array.isArray(doc.spaces) ? doc.spaces : [];
      const space = spaces.find((s) => s && s.id === id);
      if (!space) return false;
      space.name = name == null ? "" : String(name);
      return true;
    });
  }

  // A Herdr space always has a tab, so a new space starts with a login shell.
  // Herdr names the space when the desktop app takes the terminal in; the
  // given name and folder are written over Herdr's once it has.
  async function spaceCreate({ name, folder } = {}) {
    const wanted = name == null ? "" : String(name).trim();
    let cwd = null;
    if (folder != null && folder !== "") {
      cwd = String(folder);
      let isDir = false;
      try { isDir = path.isAbsolute(cwd) && fs.statSync(cwd).isDirectory(); } catch {}
      if (!isDir) throw new HcError(`no folder ${cwd}`, "invalid");
    }
    const spaceId = newId("sp");
    const tabId = newId("tb");
    const shell = process.env.SHELL || "/bin/sh";
    const res = await client.request("terminal.run", {
      argv: [shell, "-l"],
      cwd: cwd ?? homeDir(),
      labels: { "herdr.space": spaceId, "herdr.tab": tabId },
      keep: true,
    });
    const result = { space: spaceId, tab: tabId, terminal: res.address, named: true };
    if (!wanted && !cwd) return result;
    result.named = false;
    if (!(await waitForSpace(onState, spaceId, adoptWaitMs))) return result;
    try {
      await mutateDoc(client, (doc) => {
        const spaces = Array.isArray(doc.spaces) ? doc.spaces : [];
        const space = spaces.find((s) => s && s.id === spaceId);
        if (!space) return false;
        if (wanted) space.name = wanted;
        if (cwd) space.folder = cwd;
        return true;
      });
      result.named = true;
    } catch (err) {
      log?.(`hc space not named: ${err.message}`);
    }
    return result;
  }

  async function tabRename({ id, name } = {}) {
    if (!id) throw new HcError("id is required", "invalid");
    return mutateDoc(client, (doc) => {
      const spaces = Array.isArray(doc.spaces) ? doc.spaces : [];
      for (const space of spaces) {
        const tabs = Array.isArray(space?.tabs) ? space.tabs : [];
        const tab = tabs.find((t) => t && t.id === id);
        if (tab) {
          tab.name = name == null ? "" : String(name);
          return true;
        }
      }
      return false;
    });
  }

  async function foldersSearch({ query } = {}) {
    const home = homeDir();
    const all = new Set();
    const [a, b] = await Promise.all([findDirs(home), findDirs(path.join(home, "Code"))]);
    for (const item of [...a, ...b]) all.add(normPath(item));
    const q = String(query ?? "").trim().toLowerCase();
    const h = normPath(home);
    const isPath = q.startsWith("~") || q.startsWith("/");
    const target = q.startsWith("~") ? `${h.toLowerCase()}${q.slice(1)}` : q;
    const scored = [];
    for (const p of all) {
      const lower = p.toLowerCase();
      const bName = baseName(lower);
      let score = 0;
      if (isPath) score = lower.startsWith(target) ? 3 : 0;
      else if (bName.startsWith(q)) score = 3;
      else if (bName.includes(q)) score = 2;
      else if (lower.includes(q)) score = 1;
      if (score) scored.push({ path: p, score });
    }
    scored.sort((x, y) => y.score - x.score || x.path.length - y.path.length || x.path.localeCompare(y.path));
    const folders = scored.slice(0, 50).map(({ path: p }) => ({
      path: p,
      name: baseName(p),
      git: fs.existsSync(path.join(p, ".git")),
    }));
    return { folders };
  }

  return {
    agentSend,
    agentKeys,
    agentInterrupt,
    agentUpload,
    agentClose,
    agentStart,
    spaceRename,
    spaceCreate,
    tabRename,
    foldersSearch,
  };
}

#!/usr/bin/env node
// Collects remaining subscription usage for the Herdr usage panel.
// Writes ~/.local/state/herdr/usage.json atomically and prints the same JSON.
// Never reads or reuses a tool's stored credentials or tokens.

import { spawn } from "node:child_process";
import { constants as fsConstants } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { query } from "@anthropic-ai/claude-agent-sdk";

const TOOL_TIMEOUT_MS = 20_000;
const OPENCODE_USAGE_URL = "https://opencode.ai/inference/go/v1/usage";
const USAGE_FILE = path.join(os.homedir(), ".local", "state", "herdr", "usage.json");
const OPENCODE_KEY_FILE = path.join(os.homedir(), ".config", "herdr-usage", "opencode-go.key");
const OPENCODE_LABEL_FILE = path.join(os.homedir(), ".config", "herdr-usage", "opencode-go.label");

function clampPercent(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const clamped = Math.max(0, Math.min(100, value));
  return Math.round(clamped * 10) / 10;
}

function epochMsFromIso(value) {
  if (typeof value !== "string" || value.trim() === "") return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) && ms > 0 ? ms : null;
}

function epochMsFromSeconds(value) {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return null;
  const ms = Math.round(value * 1000);
  return ms > 0 ? ms : null;
}

function makeLimit(name, left, resetsAt) {
  const leftPercent = clampPercent(left);
  if (leftPercent === null) return null;
  return { name, left: leftPercent, resets_at: resetsAt ?? null };
}

function sanitizeError(error) {
  const raw =
    typeof error === "string"
      ? error
      : error && typeof error.message === "string"
        ? error.message
        : "failed";
  const line = raw.split(/\r?\n/)[0].trim() || "failed";
  const redacted = line
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "<email>")
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+/g, "<email>")
    .replace(/\b(?:oc_sk_[A-Za-z0-9_-]+|sk-[A-Za-z0-9_-]+|Bearer\s+\S+)/gi, "<redacted>");
  return redacted.length > 140 ? `${redacted.slice(0, 137)}...` : redacted;
}

function createDeadline(ms) {
  const controller = new AbortController();
  const state = { timedOut: false };
  const timer = setTimeout(() => {
    state.timedOut = true;
    controller.abort();
  }, ms);
  const { signal } = controller;

  return {
    signal,
    state,
    clear() {
      clearTimeout(timer);
    },
    race(work) {
      return new Promise((resolve, reject) => {
        let settled = false;
        const onAbort = () => {
          if (settled) return;
          settled = true;
          reject(new Error("timed out"));
        };
        if (signal.aborted) {
          onAbort();
          return;
        }
        signal.addEventListener("abort", onAbort, { once: true });
        work.then(
          (value) => {
            if (settled) return;
            settled = true;
            signal.removeEventListener("abort", onAbort);
            resolve(value);
          },
          (error) => {
            if (settled) return;
            settled = true;
            signal.removeEventListener("abort", onAbort);
            reject(error);
          },
        );
      });
    },
  };
}

function errorResult(tool, { account = null, plan = null, error, timedOut = false, at = Date.now() }) {
  return {
    tool,
    account,
    plan,
    state: "error",
    error: timedOut ? "timed out" : sanitizeError(error),
    at,
    limits: [],
  };
}

async function findOnPath(command) {
  const dirs = (process.env.PATH ?? "").split(path.delimiter).filter(Boolean);
  const extensions =
    process.platform === "win32"
      ? (process.env.PATHEXT ?? ".EXE;.CMD;.BAT;.COM").split(";").filter(Boolean)
      : [""];
  for (const dir of dirs) {
    for (const extension of extensions) {
      const candidate = path.join(dir, command + extension);
      try {
        const stat = await fs.stat(candidate);
        if (!stat.isFile()) continue;
        if (process.platform !== "win32") await fs.access(candidate, fsConstants.X_OK);
        return candidate;
      } catch {
        // keep looking
      }
    }
  }
  return null;
}

function runCommand(command, args, { signal, cwd } = {}) {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(command, args, {
        cwd,
        shell: false,
        stdio: ["ignore", "pipe", "pipe"],
      });
    } catch (error) {
      resolve({ error, code: null, stdout: "", stderr: "", aborted: false });
      return;
    }

    let stdout = "";
    let stderr = "";
    let settled = false;
    const maxBytes = 4 * 1024 * 1024;

    const finish = (result) => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener("abort", onAbort);
      resolve(result);
    };

    const onAbort = () => {
      try {
        child.kill("SIGKILL");
      } catch {
        // already gone
      }
      finish({ code: null, stdout, stderr, aborted: true, error: new Error("timed out") });
    };

    if (signal?.aborted) {
      onAbort();
      return;
    }
    signal?.addEventListener("abort", onAbort, { once: true });

    child.stdout.on("data", (chunk) => {
      if (stdout.length < maxBytes) stdout += chunk.toString("utf8");
    });
    child.stderr.on("data", (chunk) => {
      if (stderr.length < maxBytes) stderr += chunk.toString("utf8");
    });
    child.on("error", (error) => {
      finish({ error, code: null, stdout, stderr, aborted: false });
    });
    child.on("close", (code, exitSignal) => {
      finish({ code, signal: exitSignal, stdout, stderr, aborted: false });
    });
  });
}

async function readClaude(deadline) {
  const at = Date.now();
  const claudePath = await findOnPath("claude");
  if (!claudePath) {
    return { tool: "claude", account: null, plan: null, state: "not-installed", at, limits: [] };
  }

  const sdkAbort = new AbortController();
  let session = null;
  let account = null;
  let plan = null;

  const cleanup = () => {
    try {
      sdkAbort.abort();
    } catch {
      // ignore
    }
    try {
      session?.close?.();
    } catch {
      // ignore
    }
  };
  deadline.signal.addEventListener("abort", cleanup, { once: true });

  try {
    // An input stream that never yields lets the SDK initialize a session
    // without sending a prompt or starting a conversation turn.
    const prompt = (async function* () {
      await new Promise((resolve) => {
        if (sdkAbort.signal.aborted) {
          resolve();
          return;
        }
        sdkAbort.signal.addEventListener("abort", resolve, { once: true });
      });
    })();

    session = query({
      prompt,
      options: {
        persistSession: false,
        abortController: sdkAbort,
        pathToClaudeCodeExecutable: claudePath,
        settingSources: [],
        allowedTools: [],
        mcpServers: {},
        strictMcpConfig: true,
        cwd: os.homedir(),
        env: {
          ...process.env,
          ENABLE_CLAUDEAI_MCP_SERVERS: "false",
          FORCE_CODE_TERMINAL: undefined,
          CLAUDE_CODE_AUTO_CONNECT_IDE: "0",
          CLAUDE_CODE_IDE_SKIP_AUTO_INSTALL: "1",
        },
        stderr: () => {},
      },
    });

    const init = await session.initializationResult();
    const initAccount = init?.account ?? {};
    if (typeof initAccount.email === "string" && initAccount.email.trim() !== "") {
      account = initAccount.email.trim();
    }

    const usage = await session.usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET({
      skipBehaviors: true,
    });
    const usagePlan =
      typeof initAccount.subscriptionType === "string" && initAccount.subscriptionType.trim() !== ""
        ? initAccount.subscriptionType.trim()
        : typeof usage?.subscription_type === "string" && usage.subscription_type.trim() !== ""
          ? usage.subscription_type.trim()
          : null;
    plan = usagePlan;

    if (!usage || usage.rate_limits_available !== true) {
      const hasSubscriptionPlan = Boolean(plan || usage?.subscription_type);
      return {
        tool: "claude",
        account,
        plan,
        state: hasSubscriptionPlan ? "no-access" : "no-limits",
        at: Date.now(),
        limits: [],
      };
    }

    const rateLimits = usage.rate_limits;
    if (!rateLimits) {
      return { tool: "claude", account, plan, state: "no-limits", at: Date.now(), limits: [] };
    }

    const limits = [];
    const add = (name, used, resetsAt) => {
      const left = typeof used === "number" && Number.isFinite(used) ? 100 - used : null;
      const limit = makeLimit(name, left, resetsAt);
      if (limit) limits.push(limit);
    };

    const fiveHour = rateLimits.five_hour;
    if (fiveHour && typeof fiveHour === "object") {
      add("5-hour", fiveHour.utilization, epochMsFromIso(fiveHour.resets_at));
    }
    const sevenDay = rateLimits.seven_day;
    if (sevenDay && typeof sevenDay === "object") {
      add("weekly", sevenDay.utilization, epochMsFromIso(sevenDay.resets_at));
    }

    if (Array.isArray(rateLimits.model_scoped)) {
      for (const entry of rateLimits.model_scoped) {
        if (!entry || typeof entry.display_name !== "string") continue;
        add(entry.display_name, entry.utilization, epochMsFromIso(entry.resets_at));
      }
    }

    const spend = rateLimits.spend;
    if (
      spend &&
      spend.enabled === true &&
      typeof spend.used?.amount_minor === "number" &&
      typeof spend.limit?.amount_minor === "number" &&
      spend.limit.amount_minor > 0 &&
      typeof spend.used.currency === "string" &&
      spend.used.currency.trim() !== "" &&
      spend.used.currency.trim() === String(spend.limit.currency ?? "").trim() &&
      spend.used.exponent === spend.limit.exponent
    ) {
      add("monthly spend", (spend.used.amount_minor / spend.limit.amount_minor) * 100, null);
    } else {
      const extra = rateLimits.extra_usage;
      if (extra && extra.is_enabled === true) {
        let usedPercent = null;
        if (
          typeof extra.used_credits === "number" &&
          typeof extra.monthly_limit === "number" &&
          extra.monthly_limit > 0
        ) {
          usedPercent = (extra.used_credits / extra.monthly_limit) * 100;
        } else if (typeof extra.utilization === "number" && Number.isFinite(extra.utilization)) {
          usedPercent = extra.utilization;
        }
        if (usedPercent !== null && usedPercent >= 0) {
          add("monthly spend", usedPercent, null);
        }
      }
    }

    return {
      tool: "claude",
      account,
      plan,
      state: limits.length > 0 ? "ok" : "no-limits",
      at: Date.now(),
      limits,
    };
  } catch (error) {
    return errorResult("claude", {
      account,
      plan,
      error,
      timedOut: deadline.state.timedOut,
      at: Date.now(),
    });
  } finally {
    deadline.signal.removeEventListener("abort", cleanup);
    cleanup();
  }
}

async function readCodex(deadline) {
  const at = Date.now();
  const codexPath = await findOnPath("codex");
  if (!codexPath) {
    return { tool: "codex", account: null, plan: null, state: "not-installed", at, limits: [] };
  }

  let child = null;
  let account = null;
  let plan = null;
  let disposed = false;
  const pending = new Map();
  let nextId = 1;
  let buffer = "";

  const rejectPending = (error) => {
    for (const entry of pending.values()) entry.reject(error);
    pending.clear();
  };

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    deadline.signal.removeEventListener("abort", onAbort);
    rejectPending(new Error("codex closed"));
    if (!child) return;
    try {
      child.stdin.end();
    } catch {
      // ignore
    }
    try {
      child.kill("SIGTERM");
      const killTimer = setTimeout(() => {
        try {
          child.kill("SIGKILL");
        } catch {
          // already gone
        }
      }, 300);
      killTimer.unref();
    } catch {
      // already gone
    }
    child.stdout?.destroy();
    child.stderr?.destroy();
    child.unref();
  };

  function onAbort() {
    dispose();
  }

  try {
    child = spawn(codexPath, ["app-server"], {
      cwd: os.homedir(),
      shell: false,
      stdio: ["pipe", "pipe", "pipe"],
    });

    child.stdout.on("data", (chunk) => {
      buffer += chunk.toString("utf8");
      let newlineIndex;
      while ((newlineIndex = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, newlineIndex).trim();
        buffer = buffer.slice(newlineIndex + 1);
        if (!line) continue;
        let message;
        try {
          message = JSON.parse(line);
        } catch {
          continue;
        }
        if (message.id !== undefined && pending.has(message.id)) {
          const entry = pending.get(message.id);
          pending.delete(message.id);
          if (message.error) {
            const code = message.error.code ?? "unknown";
            const detail = typeof message.error.message === "string" ? `: ${message.error.message}` : "";
            entry.reject(new Error(`codex JSON-RPC ${code}${detail}`));
          } else {
            entry.resolve(message.result);
          }
        }
      }
    });
    child.stderr.on("data", () => {});
    child.on("error", (error) => rejectPending(error));
    child.on("exit", () => rejectPending(new Error("codex exited")));
    child.stdin.on("error", () => {});

    deadline.signal.addEventListener("abort", onAbort, { once: true });
    if (deadline.signal.aborted) {
      dispose();
      throw new Error("timed out");
    }

    const send = (payload) => {
      if (!child || child.killed) throw new Error("codex is not running");
      child.stdin.write(`${JSON.stringify(payload)}\n`);
    };

    const request = (method, params) =>
      new Promise((resolve, reject) => {
        const id = nextId++;
        pending.set(id, { resolve, reject });
        const payload = { jsonrpc: "2.0", id, method };
        if (params !== undefined) payload.params = params;
        try {
          send(payload);
        } catch (error) {
          pending.delete(id);
          reject(error);
        }
      });

    const notify = (method, params) => {
      const payload = { jsonrpc: "2.0", method };
      if (params !== undefined) payload.params = params;
      send(payload);
    };

    await request("initialize", {
      clientInfo: { name: "herdr-usage", title: "herdr-usage", version: "0.1.0" },
      capabilities: { experimentalApi: true },
    });
    notify("initialized", {});

    const accountResponse = await request("account/read", { refreshToken: false });
    const codexAccount = accountResponse?.account ?? null;
    const isChatGpt = codexAccount?.type === "chatgpt";
    if (isChatGpt) {
      if (typeof codexAccount.email === "string" && codexAccount.email.trim() !== "") {
        account = codexAccount.email.trim();
      }
      if (typeof codexAccount.planType === "string" && codexAccount.planType.trim() !== "") {
        plan = codexAccount.planType.trim();
      }
    }

    if (!codexAccount) {
      return {
        tool: "codex",
        account: null,
        plan: null,
        state: accountResponse?.requiresOpenaiAuth ? "no-access" : "no-limits",
        at: Date.now(),
        limits: [],
      };
    }

    if (!isChatGpt) {
      return {
        tool: "codex",
        account: null,
        plan: typeof codexAccount.planType === "string" ? codexAccount.planType : null,
        state: "no-limits",
        at: Date.now(),
        limits: [],
      };
    }

    const rateLimitResponse = await request("account/rateLimits/read", null);
    const snapshot = rateLimitResponse?.rateLimitsByLimitId?.codex ?? rateLimitResponse?.rateLimits;
    if (!snapshot || typeof snapshot !== "object") {
      return {
        tool: "codex",
        account,
        plan,
        state: "no-limits",
        at: Date.now(),
        limits: [],
      };
    }

    if (
      typeof snapshot.planType === "string" &&
      snapshot.planType.trim() !== "" &&
      snapshot.planType !== "unknown"
    ) {
      plan = snapshot.planType.trim();
    }

    const limits = [];
    const modelSpecific = typeof snapshot.limitId === "string" && snapshot.limitId !== "codex";
    if (!modelSpecific) {
      const isMonthlyPlan = snapshot.planType === "free" || snapshot.planType === "go";
      const positions = [
        ["primary", snapshot.primary, isMonthlyPlan ? 30 * 24 * 60 : 5 * 60],
        ["secondary", snapshot.secondary, 7 * 24 * 60],
      ];
      for (const [, window, fallbackMins] of positions) {
        if (!window || typeof window.usedPercent !== "number" || !Number.isFinite(window.usedPercent)) {
          continue;
        }
        const durationMins =
          typeof window.windowDurationMins === "number" && Number.isFinite(window.windowDurationMins)
            ? window.windowDurationMins
            : fallbackMins;
        const name =
          durationMins >= 30 * 24 * 60
            ? "monthly"
            : durationMins >= 7 * 24 * 60
              ? "weekly"
              : durationMins >= 240 && durationMins <= 360
                ? "5-hour"
                : `${Math.round(durationMins)} min`;
        const limit = makeLimit(
          name,
          100 - window.usedPercent,
          epochMsFromSeconds(window.resetsAt),
        );
        if (limit) limits.push(limit);
      }

      const individual = snapshot.individualLimit;
      if (
        individual &&
        typeof individual.remainingPercent === "number" &&
        Number.isFinite(individual.remainingPercent)
      ) {
        const limit = makeLimit(
          "monthly credit limit",
          individual.remainingPercent,
          epochMsFromSeconds(individual.resetsAt),
        );
        if (limit) limits.push(limit);
      }
    }

    return {
      tool: "codex",
      account,
      plan,
      state: limits.length > 0 ? "ok" : "no-limits",
      at: Date.now(),
      limits,
    };
  } catch (error) {
    return errorResult("codex", {
      account,
      plan,
      error,
      timedOut: deadline.state.timedOut,
      at: Date.now(),
    });
  } finally {
    dispose();
  }
}

function parseResetTime(value) {
  if (typeof value === "number") {
    if (!Number.isFinite(value) || value <= 0) return null;
    return value > 10_000_000_000 ? Math.round(value) : Math.round(value * 1000);
  }
  return epochMsFromIso(value);
}

async function readAntigravity(deadline) {
  const at = Date.now();
  const agyPath = await findOnPath("agy");
  if (!agyPath) {
    return {
      tool: "antigravity",
      account: null,
      plan: null,
      state: "not-installed",
      at,
      limits: [],
    };
  }

  const localAbort = new AbortController();
  const onParentAbort = () => localAbort.abort();
  deadline.signal.addEventListener("abort", onParentAbort, { once: true });
  if (deadline.signal.aborted) localAbort.abort();

  let account = null;
  try {
    const login = await runCommand(agyPath, ["login", "--status"], {
      signal: localAbort.signal,
      cwd: os.homedir(),
    });
    if (deadline.signal.aborted || login.aborted) throw new Error("timed out");
    if (login.error) {
      if (login.error.code === "ENOENT") {
        return {
          tool: "antigravity",
          account: null,
          plan: null,
          state: "not-installed",
          at: Date.now(),
          limits: [],
        };
      }
      throw login.error;
    }
    if (login.code !== 0) {
      return {
        tool: "antigravity",
        account: null,
        plan: null,
        state: "no-access",
        at: Date.now(),
        limits: [],
      };
    }
    const emailMatch = login.stdout.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/);
    if (emailMatch) account = emailMatch[0];

    const usageArgs = ["usage", "--json"];
    const usage = await runCommand(agyPath, usageArgs, {
      signal: localAbort.signal,
      cwd: os.homedir(),
    });
    if (deadline.signal.aborted || usage.aborted) throw new Error("timed out");
    if (usage.error) {
      if (usage.error.code === "ENOENT") {
        return {
          tool: "antigravity",
          account,
          plan: null,
          state: "not-installed",
          at: Date.now(),
          limits: [],
        };
      }
      throw usage.error;
    }
    if (usage.code !== 0) {
      return errorResult("antigravity", {
        account,
        plan: null,
        error: new Error(`agy usage exited ${usage.code}`),
        at: Date.now(),
      });
    }

    let payload;
    try {
      payload = JSON.parse(usage.stdout);
    } catch {
      return errorResult("antigravity", {
        account,
        plan: null,
        error: new Error("agy usage returned invalid JSON"),
        at: Date.now(),
      });
    }

    if (!payload || payload.command?.name !== "usage" || !payload.command?.data) {
      return errorResult("antigravity", {
        account,
        plan: null,
        error: new Error("unexpected agy usage response"),
        at: Date.now(),
      });
    }
    if (payload.status !== "SUCCESS") {
      return errorResult("antigravity", {
        account,
        plan: null,
        error: new Error(`agy usage status ${typeof payload.status === "string" ? payload.status : "unknown"}`),
        at: Date.now(),
      });
    }

    const limits = [];
    const groups = payload.command.data.groups;
    if (Array.isArray(groups)) {
      for (const group of groups) {
        if (!group || !Array.isArray(group.buckets)) continue;
        const groupName = typeof group.name === "string" ? group.name.trim() : "";
        for (const bucket of group.buckets) {
          if (!bucket || typeof bucket !== "object") continue;
          if (
            typeof bucket.remaining_fraction !== "number" ||
            !Number.isFinite(bucket.remaining_fraction)
          ) {
            continue;
          }
          const bucketWindow =
            typeof bucket.window === "string" && bucket.window.trim() !== ""
              ? bucket.window.trim()
              : typeof bucket.name === "string" && bucket.name.trim() !== ""
                ? bucket.name.trim()
                : "limit";
          const windowName =
            bucketWindow === "weekly"
              ? "weekly"
              : bucketWindow === "5h" || bucketWindow === "5-hour"
                ? "5-hour"
                : bucketWindow;
          const name = groupName ? `${groupName} ${windowName}` : windowName;
          const limit = makeLimit(
            name,
            bucket.remaining_fraction * 100,
            parseResetTime(bucket.reset_time),
          );
          if (limit) limits.push(limit);
        }
      }
    }

    return {
      tool: "antigravity",
      account,
      plan: null,
      state: limits.length > 0 ? "ok" : "no-limits",
      at: Date.now(),
      limits,
    };
  } catch (error) {
    return errorResult("antigravity", {
      account,
      plan: null,
      error,
      timedOut: deadline.state.timedOut,
      at: Date.now(),
    });
  } finally {
    deadline.signal.removeEventListener("abort", onParentAbort);
    localAbort.abort();
  }
}

async function readFirstLine(filePath) {
  try {
    const text = await fs.readFile(filePath, "utf8");
    for (const line of text.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (trimmed) return trimmed;
    }
  } catch {
    // missing or unreadable
  }
  return "";
}

async function readOpencodeGo(deadline) {
  const at = Date.now();
  const label =
    (process.env.OPENCODE_GO_LABEL ?? "").trim() || (await readFirstLine(OPENCODE_LABEL_FILE)) || null;
  const key = (process.env.OPENCODE_GO_KEY ?? "").trim() || (await readFirstLine(OPENCODE_KEY_FILE));
  if (!key) {
    return {
      tool: "opencode-go",
      account: label,
      plan: null,
      state: "no-access",
      at,
      limits: [],
    };
  }

  try {
    const response = await fetch(OPENCODE_USAGE_URL, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${key}`,
        Accept: "application/json",
      },
      signal: deadline.signal,
    });

    if (response.status === 401 || response.status === 403) {
      return {
        tool: "opencode-go",
        account: label,
        plan: null,
        state: "no-access",
        at: Date.now(),
        limits: [],
      };
    }
    if (!response.ok) {
      return errorResult("opencode-go", {
        account: label,
        plan: null,
        error: new Error(`HTTP ${response.status}`),
        at: Date.now(),
      });
    }

    let data;
    try {
      data = await response.json();
    } catch {
      return errorResult("opencode-go", {
        account: label,
        plan: null,
        error: new Error("invalid JSON response"),
        at: Date.now(),
      });
    }

    const usage = data?.usage;
    if (!usage || typeof usage !== "object") {
      return errorResult("opencode-go", {
        account: label,
        plan: null,
        error: new Error("unexpected usage response"),
        at: Date.now(),
      });
    }

    const limits = [];
    const windows = [
      ["rolling", "5-hour"],
      ["weekly", "weekly"],
      ["monthly", "monthly"],
    ];
    for (const [keyName, displayName] of windows) {
      const window = usage[keyName];
      if (!window || typeof window !== "object") continue;
      const rateLimited = window.status === "rate-limited";
      const percentUsed =
        typeof window.percent === "number" && Number.isFinite(window.percent)
          ? window.percent
          : rateLimited
            ? 100
            : null;
      if (percentUsed === null) continue;
      const usedPercent = rateLimited ? Math.max(percentUsed, 100) : percentUsed;
      const limit = makeLimit(
        displayName,
        100 - usedPercent,
        parseResetTime(window.resetsAt),
      );
      if (limit) limits.push(limit);
    }

    return {
      tool: "opencode-go",
      account: label,
      plan: null,
      state: limits.length > 0 ? "ok" : "no-limits",
      at: Date.now(),
      limits,
    };
  } catch (error) {
    return errorResult("opencode-go", {
      account: label,
      plan: null,
      error,
      timedOut: deadline.state.timedOut,
      at: Date.now(),
    });
  }
}

const READERS = {
  claude: readClaude,
  codex: readCodex,
  antigravity: readAntigravity,
  "opencode-go": readOpencodeGo,
};

async function readPreviousAccounts() {
  try {
    const text = await fs.readFile(USAGE_FILE, "utf8");
    const parsed = JSON.parse(text);
    if (parsed && Array.isArray(parsed.accounts)) return parsed.accounts;
  } catch {
    // missing or invalid previous snapshot
  }
  return [];
}

function pickPrevious(previousAccounts, current) {
  const candidates = previousAccounts.filter(
    (entry) =>
      entry &&
      entry.tool === current.tool &&
      Array.isArray(entry.limits) &&
      entry.limits.length > 0 &&
      typeof entry.at === "number",
  );
  const matching =
    current.account != null
      ? candidates.filter((entry) => entry.account === current.account)
      : candidates;
  const distinctAccounts = new Set(matching.map((entry) => entry.account ?? null));
  if (current.account == null && distinctAccounts.size > 1) return null;
  matching.sort((a, b) => b.at - a.at);
  return matching[0] ?? null;
}

function finalizeAccount(current, previousAccounts) {
  if (current.state === "error") {
    const previous = pickPrevious(previousAccounts, current);
    if (previous) {
      return {
        tool: current.tool,
        account: current.account ?? previous.account ?? null,
        plan: current.plan ?? previous.plan ?? null,
        state: "error",
        error: current.error || "read failed",
        at: previous.at,
        limits: previous.limits,
      };
    }
  }
  return {
    tool: current.tool,
    account: current.account ?? null,
    plan: current.plan ?? null,
    state: current.state,
    ...(current.state === "error" ? { error: current.error || "read failed" } : {}),
    at: typeof current.at === "number" ? current.at : Date.now(),
    limits: Array.isArray(current.limits) ? current.limits : [],
  };
}

async function collectTool(tool, previousAccounts) {
  const deadline = createDeadline(TOOL_TIMEOUT_MS);
  let current;
  try {
    current = await deadline.race(READERS[tool](deadline));
  } catch (error) {
    current = {
      tool,
      account: null,
      plan: null,
      state: "error",
      error: deadline.state.timedOut ? "timed out" : sanitizeError(error),
      at: Date.now(),
      limits: [],
    };
  } finally {
    deadline.clear();
  }
  return finalizeAccount(current, previousAccounts);
}

async function writeOutput(output) {
  await fs.mkdir(path.dirname(USAGE_FILE), { recursive: true });
  const temporaryFile = `${USAGE_FILE}.${process.pid}.${Date.now()}.tmp`;
  const body = `${JSON.stringify(output, null, 2)}\n`;
  await fs.writeFile(temporaryFile, body, { mode: 0o600 });
  await fs.rename(temporaryFile, USAGE_FILE);
  process.stdout.write(body);
}

async function main() {
  const previousAccounts = await readPreviousAccounts();
  const tools = ["claude", "codex", "antigravity", "opencode-go"];
  const accounts = await Promise.all(
    tools.map(async (tool) => {
      try {
        return await collectTool(tool, previousAccounts);
      } catch (error) {
        return finalizeAccount(
          errorResult(tool, { error, at: Date.now() }),
          previousAccounts,
        );
      }
    }),
  );
  const output = {
    machine: os.hostname(),
    at: Date.now(),
    accounts,
  };
  await writeOutput(output);
}

main().catch((error) => {
  process.stderr.write(`${sanitizeError(error)}\n`);
  process.exitCode = 1;
});

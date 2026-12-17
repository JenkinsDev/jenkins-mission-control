// Claude Code Stop hook for the callouts rule.
// It holds a lead agent's turn open once when the turn was long or its last
// message names a decision, unless a callout was already posted this turn.
// It stays silent and allows the stop when HC_TERMINAL_ID is unset, the hook
// already fired for this turn, the terminal is a delegate, hc or the kanban
// server fails, or nothing in the turn needs a callout. It never uses a model
// and always exits 0.

import { execFile } from "node:child_process";
import fs from "node:fs";
import { pathToFileURL } from "node:url";

const BLOCK_REASON =
  "Before you stop, check this turn against the callouts rule. If the user has to decide something that is only written in the chat, post each one with post_callout as a decision. If you decided something they would want a say in, left the agreed plan, skipped something or could not verify it, post a note. If none of this applies, stop now and say nothing about this message.";

const PHRASES = [
  "decision",
  "decisions",
  "decide",
  "your call",
  "up to you",
  "waiting on you",
  "blocked on",
  "blocks the",
];

const PHRASE_PATTERN = new RegExp(
  "\\b(?:" + PHRASES.map((p) => p.replace(/\s+/g, "\\s+")).join("|") + ")\\b",
  "i"
);

const MAX_TAIL_BYTES = 2 * 1024 * 1024;

// Set CALLOUTS_HOOK_LOG to a file path to see why the hook stayed silent.
function trace(text) {
  const file = process.env.CALLOUTS_HOOK_LOG;
  if (!file) return;
  try {
    fs.appendFileSync(file, new Date().toISOString() + " " + text + "\n");
  } catch {
    // Tracing must never affect the hook.
  }
}

export function decide({ input, hasTerminal, isDelegate, turn, postedSince }) {
  if (!hasTerminal) return { block: false };
  if (input && input.stop_hook_active === true) return { block: false };
  if (isDelegate) return { block: false };
  if (postedSince) return { block: false };

  const message =
    input && typeof input.last_assistant_message === "string"
      ? input.last_assistant_message
      : "";
  const toolCalls = turn && typeof turn.toolCalls === "number" ? turn.toolCalls : 0;

  if (toolCalls >= 8 || PHRASE_PATTERN.test(message)) {
    return { block: true, reason: BLOCK_REASON };
  }
  return { block: false };
}

function isRealUser(record) {
  if (!record || record.type !== "user" || !record.message || record.isMeta) return false;
  const content = record.message.content;
  if (typeof content === "string") return true;
  if (Array.isArray(content)) {
    return !content.some((item) => item && item.type === "tool_result");
  }
  return false;
}

function parseTimestamp(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string") {
    const ms = Date.parse(value);
    return Number.isNaN(ms) ? null : ms;
  }
  return null;
}

export function readTurn(transcriptText) {
  const records = [];
  if (typeof transcriptText === "string") {
    for (const line of transcriptText.split("\n")) {
      if (!line.trim()) continue;
      try {
        records.push(JSON.parse(line));
      } catch {
        // Ignore lines that do not parse, including a partial first line.
      }
    }
  }

  let lastUserIndex = -1;
  for (let i = 0; i < records.length; i++) {
    if (isRealUser(records[i])) lastUserIndex = i;
  }

  const startedAt =
    lastUserIndex >= 0 ? parseTimestamp(records[lastUserIndex].timestamp) : null;

  let toolCalls = 0;
  let postedCallout = false;
  for (let i = lastUserIndex + 1; i < records.length; i++) {
    const record = records[i];
    if (
      !record ||
      record.type !== "assistant" ||
      !record.message ||
      !Array.isArray(record.message.content)
    ) {
      continue;
    }
    for (const block of record.message.content) {
      if (block && block.type === "tool_use") {
        toolCalls++;
        if (block.name === "mcp__kanban__post_callout") postedCallout = true;
      }
    }
  }

  return { startedAt, toolCalls, postedCallout };
}

function readTranscriptTail(transcriptPath) {
  if (typeof transcriptPath !== "string" || transcriptPath.length === 0) {
    throw new Error("no transcript path");
  }
  const stat = fs.statSync(transcriptPath);
  if (stat.size <= MAX_TAIL_BYTES) {
    return fs.readFileSync(transcriptPath, "utf8");
  }
  const fd = fs.openSync(transcriptPath, "r");
  try {
    const buffer = Buffer.alloc(MAX_TAIL_BYTES);
    fs.readSync(fd, buffer, 0, MAX_TAIL_BYTES, stat.size - MAX_TAIL_BYTES);
    const text = buffer.toString("utf8");
    const newline = text.indexOf("\n");
    return newline === -1 ? "" : text.slice(newline + 1);
  } finally {
    fs.closeSync(fd);
  }
}

function checkDelegate(agent) {
  return new Promise((resolve) => {
    execFile(
      "hc",
      ["get", agent, "--json"],
      { timeout: 2000 },
      (error, stdout) => {
        if (error) {
          resolve(null);
          return;
        }
        try {
          const info = JSON.parse(stdout);
          if (!info || typeof info !== "object") {
            resolve(null);
            return;
          }
          resolve(info.parent !== null);
        } catch {
          resolve(null);
        }
      }
    );
  });
}

async function serverSawCalloutSince(agent, startedAt) {
  const port = process.env.MC_KANBAN_PORT || "4317";
  const url =
    "http://127.0.0.1:" +
    port +
    "/callouts?agent=" +
    encodeURIComponent(agent) +
    "&limit=1";
  let response;
  try {
    response = await fetch(url, { signal: AbortSignal.timeout(1500) });
  } catch {
    return null;
  }
  if (!response.ok) return null;
  let data;
  try {
    data = await response.json();
  } catch {
    return null;
  }
  if (!data || !Array.isArray(data.callouts)) return null;
  if (startedAt === null) return false;
  return data.callouts.some(
    (callout) =>
      callout &&
      typeof callout.created_at === "number" &&
      callout.created_at >= startedAt
  );
}

export async function main() {
  try {
    const raw = fs.readFileSync(0, "utf8");
    const input = JSON.parse(raw);
    if (!input || typeof input !== "object") return;

    const agent = process.env.HC_TERMINAL_ID;
    const hasTerminal = typeof agent === "string" && agent.length > 0;
    if (!hasTerminal) return trace("no HC_TERMINAL_ID");
    if (input.stop_hook_active === true) return trace("already continued by a stop hook");

    const isDelegate = await checkDelegate(agent);
    if (isDelegate === null) return trace("hc get failed");
    if (isDelegate) return trace("delegate");

    const transcriptText = readTranscriptTail(input.transcript_path);
    const turn = readTurn(transcriptText);

    let postedSince = turn.postedCallout;
    if (!postedSince) {
      const posted = await serverSawCalloutSince(agent, turn.startedAt);
      if (posted === null) return trace("kanban server did not answer");
      postedSince = posted;
    }
    trace(JSON.stringify({ agent, turn, postedSince }));

    const result = decide({ input, hasTerminal, isDelegate, turn, postedSince });
    if (result.block) {
      process.stdout.write(
        JSON.stringify({ decision: "block", reason: result.reason }) + "\n"
      );
    }
  } catch (error) {
    // Stay silent and allow the stop.
    trace("error: " + (error && error.message));
  }
}

// The installed command reaches this file through a symlink, and Node gives
// import.meta.url the real path, so compare real paths.
function invokedDirectly() {
  try {
    return import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href;
  } catch {
    return false;
  }
}

if (invokedDirectly()) {
  main().catch(() => {});
}

import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { decide, readTurn } from "../callouts-stop.mjs";

const SCRIPT_PATH = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "callouts-stop.mjs"
);

const REASON =
  "Before you stop, check this turn against the callouts rule. If the user has to decide something that is only written in the chat, post each one with post_callout as a decision. If you decided something they would want a say in, left the agreed plan, skipped something or could not verify it, post a note. If none of this applies, stop now and say nothing about this message.";

const baseFacts = {
  input: { stop_hook_active: false, last_assistant_message: "All done." },
  hasTerminal: true,
  isDelegate: false,
  turn: { startedAt: 1000, toolCalls: 0, postedCallout: false },
  postedSince: false,
};

test("decide allows when HC_TERMINAL_ID is unset", () => {
  const result = decide({
    ...baseFacts,
    hasTerminal: false,
    input: { stop_hook_active: false, last_assistant_message: "There is a decision." },
    turn: { startedAt: 1000, toolCalls: 20, postedCallout: false },
  });
  assert.deepEqual(result, { block: false });
});

test("decide allows when stop_hook_active is true", () => {
  const result = decide({
    ...baseFacts,
    input: { stop_hook_active: true, last_assistant_message: "There is a decision." },
    turn: { startedAt: 1000, toolCalls: 20, postedCallout: false },
  });
  assert.deepEqual(result, { block: false });
});

test("decide allows when the terminal is a delegate", () => {
  const result = decide({
    ...baseFacts,
    isDelegate: true,
    input: { stop_hook_active: false, last_assistant_message: "There is a decision." },
    turn: { startedAt: 1000, toolCalls: 20, postedCallout: false },
  });
  assert.deepEqual(result, { block: false });
});

test("decide allows when a callout was posted this turn", () => {
  const result = decide({
    ...baseFacts,
    postedSince: true,
    input: { stop_hook_active: false, last_assistant_message: "There is a decision." },
    turn: { startedAt: 1000, toolCalls: 20, postedCallout: true },
  });
  assert.deepEqual(result, { block: false });
});

test("decide blocks a turn with 8 or more tool calls", () => {
  assert.deepEqual(
    decide({
      ...baseFacts,
      turn: { startedAt: 1000, toolCalls: 8, postedCallout: false },
    }),
    { block: true, reason: REASON }
  );
  assert.deepEqual(
    decide({
      ...baseFacts,
      turn: { startedAt: 1000, toolCalls: 12, postedCallout: false },
    }),
    { block: true, reason: REASON }
  );
});

test("decide allows a short turn without a matching phrase", () => {
  assert.deepEqual(
    decide({
      ...baseFacts,
      turn: { startedAt: 1000, toolCalls: 7, postedCallout: false },
    }),
    { block: false }
  );
});

test("decide blocks when the last message matches a phrase, without case", () => {
  const samples = [
    "I have a decision for you.",
    "There are several DECISIONS open.",
    "You need to DECIDE this.",
    "The rest is Your Call.",
    "That part is up to you.",
    "I am waiting on you for this.",
    "This is blocked on the key.",
    "That blocks the release.",
  ];
  for (const sample of samples) {
    assert.deepEqual(
      decide({
        ...baseFacts,
        input: { stop_hook_active: false, last_assistant_message: sample },
      }),
      { block: true, reason: REASON },
      sample
    );
  }
});

test("decide matches whole words and phrases only", () => {
  for (const sample of [
    "I decided to keep the name.",
    "Your callback is fine.",
    "It blocked once before.",
    "That blocks them from starting.",
    "The decisionsss are listed.",
  ]) {
    assert.deepEqual(
      decide({
        ...baseFacts,
        input: { stop_hook_active: false, last_assistant_message: sample },
      }),
      { block: false },
      sample
    );
  }
});

test("readTurn finds the last real user message and counts tool calls after it", () => {
  const text = [
    JSON.stringify({
      type: "user",
      message: { content: "first prompt" },
      timestamp: "2026-12-17T11:00:00.000Z",
    }),
    JSON.stringify({
      type: "assistant",
      message: { content: [{ type: "tool_use", name: "Bash", id: "1" }] },
    }),
    JSON.stringify({
      type: "user",
      message: { content: "second prompt" },
      timestamp: "2026-12-17T12:00:00.000Z",
    }),
    JSON.stringify({
      type: "assistant",
      message: {
        content: [
          { type: "tool_use", name: "Bash", id: "2" },
          { type: "text", text: "working" },
          { type: "tool_use", name: "Read", id: "3" },
        ],
      },
    }),
  ].join("\n");

  assert.deepEqual(readTurn(text), {
    startedAt: Date.parse("2026-12-17T12:00:00.000Z"),
    toolCalls: 2,
    postedCallout: false,
  });
});

test("readTurn does not count tool_result user records as a turn start", () => {
  const text = [
    JSON.stringify({
      type: "user",
      message: { content: "real prompt" },
      timestamp: "2026-12-17T12:00:00.000Z",
    }),
    JSON.stringify({
      type: "assistant",
      message: { content: [{ type: "tool_use", name: "Bash", id: "1" }] },
    }),
    JSON.stringify({
      type: "user",
      message: {
        content: [
          { type: "tool_result", tool_use_id: "1", content: "ok" },
        ],
      },
      timestamp: "2026-12-17T12:00:05.000Z",
    }),
    JSON.stringify({
      type: "assistant",
      message: { content: [{ type: "tool_use", name: "Read", id: "2" }] },
    }),
  ].join("\n");

  assert.deepEqual(readTurn(text), {
    startedAt: Date.parse("2026-12-17T12:00:00.000Z"),
    toolCalls: 2,
    postedCallout: false,
  });
});

test("readTurn accepts an array user message with no tool_result item", () => {
  const text = [
    JSON.stringify({
      type: "user",
      message: { content: [{ type: "text", text: "real prompt" }] },
      timestamp: "2026-12-17T12:00:00.000Z",
    }),
    JSON.stringify({
      type: "assistant",
      message: { content: [{ type: "tool_use", name: "Bash", id: "1" }] },
    }),
  ].join("\n");

  assert.deepEqual(readTurn(text), {
    startedAt: Date.parse("2026-12-17T12:00:00.000Z"),
    toolCalls: 1,
    postedCallout: false,
  });
});

test("readTurn detects a post_callout tool call in the turn", () => {
  const text = [
    JSON.stringify({
      type: "user",
      message: { content: "do the work" },
      timestamp: "2026-12-17T12:00:00.000Z",
    }),
    JSON.stringify({
      type: "assistant",
      message: {
        content: [{ type: "tool_use", name: "mcp__kanban__post_callout", id: "1" }],
      },
    }),
    JSON.stringify({
      type: "assistant",
      message: { content: [{ type: "tool_use", name: "Bash", id: "2" }] },
    }),
  ].join("\n");

  assert.deepEqual(readTurn(text), {
    startedAt: Date.parse("2026-12-17T12:00:00.000Z"),
    toolCalls: 2,
    postedCallout: true,
  });
});

test("readTurn ignores broken and partial lines", () => {
  const text = [
    'partial line from the middle of the file "type":"user"',
    JSON.stringify({
      type: "user",
      message: { content: "real prompt" },
      timestamp: "2026-12-17T12:00:00.000Z",
    }),
    "{not json at all",
    JSON.stringify({
      type: "assistant",
      message: { content: [{ type: "tool_use", name: "Bash", id: "1" }] },
    }),
  ].join("\n");

  assert.deepEqual(readTurn(text), {
    startedAt: Date.parse("2026-12-17T12:00:00.000Z"),
    toolCalls: 1,
    postedCallout: false,
  });
});

test("readTurn counts everything when there is no real user message", () => {
  const text = [
    JSON.stringify({
      type: "assistant",
      message: { content: [{ type: "tool_use", name: "Bash", id: "1" }] },
    }),
    JSON.stringify({
      type: "user",
      message: { content: [{ type: "tool_result", tool_use_id: "1" }] },
      timestamp: "2026-12-17T12:00:05.000Z",
    }),
    JSON.stringify({
      type: "assistant",
      message: { content: [{ type: "tool_use", name: "mcp__kanban__post_callout", id: "2" }] },
    }),
  ].join("\n");

  assert.deepEqual(readTurn(text), {
    startedAt: null,
    toolCalls: 2,
    postedCallout: true,
  });
});

function listen(server) {
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve(server.address().port));
  });
}

function close(server) {
  return new Promise((resolve) => server.close(() => resolve()));
}

function runHook(input, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [SCRIPT_PATH], { env });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    child.on("error", reject);
    child.on("close", (status) => resolve({ status, stdout, stderr }));
    child.stdin.end(input);
  });
}

test("end to end: spawns the hook with stdin, transcript, fake hc and a local server", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "callouts-stop-"));
  const binDir = path.join(dir, "bin");
  fs.mkdirSync(binDir);
  const hcPath = path.join(binDir, "hc");
  fs.writeFileSync(hcPath, '#!/bin/sh\nprintf \'{"parent":null}\\n\'\n');
  fs.chmodSync(hcPath, 0o755);

  const startedAt = Date.parse("2026-12-17T12:00:00.000Z");
  const toolUseBlocks = [];
  for (let i = 0; i < 8; i++) {
    toolUseBlocks.push({ type: "tool_use", name: "Bash", id: String(i) });
  }
  const transcriptPath = path.join(dir, "transcript.jsonl");
  fs.writeFileSync(
    transcriptPath,
    [
      JSON.stringify({
        type: "user",
        message: { content: "do the work" },
        timestamp: "2026-12-17T12:00:00.000Z",
      }),
      JSON.stringify({
        type: "assistant",
        message: { content: toolUseBlocks },
      }),
    ].join("\n") + "\n"
  );

  let status = 200;
  let responseBody = { callouts: [], rev: 1 };
  const requests = [];
  const server = http.createServer((req, res) => {
    requests.push(req.url);
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(responseBody));
  });
  const port = await listen(server);

  try {
    const input = JSON.stringify({
      session_id: "s1",
      transcript_path: transcriptPath,
      hook_event_name: "Stop",
      stop_hook_active: false,
      last_assistant_message: "All done.",
    });
    const envBase = { ...process.env };
    delete envBase.HC_TERMINAL_ID;
    envBase.PATH = binDir + ":" + (envBase.PATH || "");
    envBase.MC_KANBAN_PORT = String(port);

    const unset = await runHook(input, envBase);
    assert.equal(unset.status, 0);
    assert.equal(unset.stdout, "");
    assert.equal(requests.length, 0);

    const setEnv = { ...envBase, HC_TERMINAL_ID: "t42" };
    const blocked = await runHook(input, setEnv);
    assert.equal(blocked.status, 0);
    assert.deepEqual(JSON.parse(blocked.stdout), {
      decision: "block",
      reason: REASON,
    });
    assert.equal(requests.length, 1);
    assert.equal(requests[0], "/callouts?agent=t42&limit=1");

    responseBody = {
      callouts: [{ id: 1, created_at: startedAt + 1000 }],
      rev: 2,
    };
    const posted = await runHook(input, setEnv);
    assert.equal(posted.status, 0);
    assert.equal(posted.stdout, "");

    responseBody = {
      callouts: [{ id: 2, created_at: startedAt - 1000 }],
      rev: 3,
    };
    const older = await runHook(input, setEnv);
    assert.equal(older.status, 0);
    assert.equal(JSON.parse(older.stdout).decision, "block");

    status = 500;
    responseBody = { error: { code: "internal", message: "boom" } };
    const errored = await runHook(input, setEnv);
    assert.equal(errored.status, 0);
    assert.equal(errored.stdout, "");
  } finally {
    await close(server);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { decide, parseQuestions, toCallout } from "../ask-callouts.mjs";

const SCRIPT_PATH = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "ask-callouts.mjs"
);

const DELEGATE_REASON =
  'Don\'t use a question tool here. Send your questions to your lead with hc send t115 "<questions>" and wait; the answer will arrive as a message.';

test("parseQuestions reads the Claude question tool input", () => {
  const input = {
    tool_name: "AskUserQuestion",
    tool_input: {
      questions: [
        {
          question: "Which color?",
          header: "Color",
          options: [
            { label: "Red", description: "The warm one" },
            { label: "Blue", description: "The cool one" },
          ],
          multiSelect: false,
        },
        {
          question: "Which sizes?",
          header: "Sizes",
          options: [{ label: "S", description: "" }],
          multiSelect: true,
        },
      ],
    },
  };
  assert.deepEqual(parseQuestions("claude", input), [
    {
      question: "Which color?",
      header: "Color",
      options: [
        { label: "Red", description: "The warm one" },
        { label: "Blue", description: "The cool one" },
      ],
      multiple: false,
    },
    {
      question: "Which sizes?",
      header: "Sizes",
      options: [{ label: "S", description: "" }],
      multiple: true,
    },
  ]);
});

test("parseQuestions reads the Codex question tool input", () => {
  const input = {
    tool_name: "request_user_input",
    tool_input: {
      questions: [
        {
          id: "q1",
          header: "Color",
          question: "Which color?",
          options: [
            { label: "Red", description: "The warm one" },
            { label: "Blue", description: "The cool one" },
          ],
        },
      ],
    },
  };
  assert.deepEqual(parseQuestions("codex", input), [
    {
      question: "Which color?",
      header: "Color",
      options: [
        { label: "Red", description: "The warm one" },
        { label: "Blue", description: "The cool one" },
      ],
      multiple: false,
    },
  ]);
});

test("parseQuestions reads the Antigravity question tool input", () => {
  const input = {
    toolCall: {
      id: "call1",
      name: "ask_question",
      args: {
        questions: [
          {
            question: "Which color?",
            options: ["Red", "Blue"],
            is_multi_select: false,
          },
          {
            question: "Which sizes?",
            options: ["S", "M"],
            is_multi_select: true,
          },
        ],
      },
    },
    conversationId: "c1",
    cwd: "/tmp",
  };
  assert.deepEqual(parseQuestions("antigravity", input), [
    {
      question: "Which color?",
      header: "",
      options: [
        { label: "Red", description: "" },
        { label: "Blue", description: "" },
      ],
      multiple: false,
    },
    {
      question: "Which sizes?",
      header: "",
      options: [
        { label: "S", description: "" },
        { label: "M", description: "" },
      ],
      multiple: true,
    },
  ]);
});

test("parseQuestions returns null for another tool", () => {
  assert.equal(
    parseQuestions("claude", { tool_name: "Bash", tool_input: { command: "ls" } }),
    null
  );
  assert.equal(
    parseQuestions("codex", { tool_name: "Bash", tool_input: { command: "ls" } }),
    null
  );
  assert.equal(
    parseQuestions("antigravity", {
      toolCall: { name: "run_command", args: { questions: [] } },
    }),
    null
  );
  assert.equal(
    parseQuestions("antigravity", { toolCall: { args: {} } }),
    null
  );
});

test("parseQuestions returns an empty list when questions is missing", () => {
  assert.deepEqual(
    parseQuestions("claude", { tool_name: "AskUserQuestion", tool_input: {} }),
    []
  );
  assert.deepEqual(
    parseQuestions("claude", { tool_name: "AskUserQuestion" }),
    []
  );
  assert.deepEqual(
    parseQuestions("codex", { tool_name: "request_user_input", tool_input: {} }),
    []
  );
  assert.deepEqual(
    parseQuestions("antigravity", {
      toolCall: { name: "ask_question", args: {} },
    }),
    []
  );
});

test("parseQuestions never throws on malformed bodies and fills empty values", () => {
  assert.equal(parseQuestions("claude", null), null);
  assert.equal(parseQuestions("claude", "text"), null);
  assert.equal(parseQuestions("claude", []), null);
  assert.equal(parseQuestions("codex", undefined), null);
  assert.equal(parseQuestions("antigravity", {}), null);
  assert.equal(parseQuestions("unknown", { tool_name: "AskUserQuestion" }), null);

  assert.deepEqual(
    parseQuestions("claude", {
      tool_name: "AskUserQuestion",
      tool_input: {
        questions: [
          null,
          { question: 5, header: "H", options: "x", multiSelect: "yes" },
          {
            question: "Q",
            options: [null, { label: 1, description: [] }, { label: "A" }],
          },
        ],
      },
    }),
    [
      { question: "", header: "", options: [], multiple: false },
      { question: "", header: "H", options: [], multiple: false },
      {
        question: "Q",
        header: "",
        options: [
          { label: "", description: "" },
          { label: "", description: "" },
          { label: "A", description: "" },
        ],
        multiple: false,
      },
    ]
  );

  assert.deepEqual(
    parseQuestions("codex", {
      tool_name: "request_user_input",
      tool_input: { questions: "not a list" },
    }),
    []
  );

  assert.deepEqual(
    parseQuestions("antigravity", {
      toolCall: {
        name: "ask_question",
        args: {
          questions: [
            null,
            { question: null, options: [42, "Red"], is_multi_select: "yes" },
          ],
        },
      },
    }),
    [
      { question: "", header: "", options: [], multiple: false },
      {
        question: "",
        header: "",
        options: [
          { label: "", description: "" },
          { label: "Red", description: "" },
        ],
        multiple: false,
      },
    ]
  );
});

const questions = [
  {
    question: "Which color?",
    header: "Color",
    options: [
      { label: "Red", description: "" },
      { label: "Blue", description: "" },
    ],
    multiple: false,
  },
];

test("decide allows when there are no questions", () => {
  assert.deepEqual(
    decide({ terminal: "t42", parent: null, questions: null }),
    { action: "allow" }
  );
  assert.deepEqual(
    decide({ terminal: "t42", parent: null, questions: [] }),
    { action: "allow" }
  );
});

test("decide allows when HC_TERMINAL_ID is unset", () => {
  assert.deepEqual(
    decide({ terminal: null, parent: null, questions }),
    { action: "allow" }
  );
  assert.deepEqual(
    decide({ terminal: "", parent: "t115", questions }),
    { action: "allow" }
  );
});

test("decide allows when hc failed", () => {
  assert.deepEqual(
    decide({ terminal: "t42", parent: undefined, questions }),
    { action: "allow" }
  );
});

test("decide denies a delegate and names its parent", () => {
  assert.deepEqual(
    decide({ terminal: "t42", parent: "t115", questions }),
    { action: "deny", reason: DELEGATE_REASON }
  );
});

test("decide posts for a lead", () => {
  assert.deepEqual(
    decide({ terminal: "t42", parent: null, questions }),
    { action: "post" }
  );
});

test("toCallout drops a single option and lists it in the body", () => {
  assert.deepEqual(
    toCallout({
      question: "Pick one?",
      header: "Pick",
      options: [{ label: "Red", description: "" }],
      multiple: false,
    }),
    { title: "Pick one?", body: "- **Red**" }
  );
});

test("toCallout keeps 2 to 6 valid options and explains them", () => {
  assert.deepEqual(
    toCallout({
      question: "Which color?",
      header: "Color",
      options: [
        { label: " Red ", description: " The warm one " },
        { label: "Blue", description: "Blue" },
      ],
      multiple: false,
    }),
    {
      title: "Which color?",
      body: "- **Red**: The warm one",
      options: ["Red", "Blue"],
    }
  );

  const six = ["A", "B", "C", "D", "E", "F"].map((label) => ({
    label,
    description: "",
  }));
  assert.deepEqual(
    toCallout({ question: "Six?", header: "", options: six, multiple: false }),
    { title: "Six?", body: "", options: ["A", "B", "C", "D", "E", "F"] }
  );

  const boundary = [
    { label: "A".repeat(160), description: "" },
    { label: "B", description: "" },
  ];
  assert.deepEqual(
    toCallout({
      question: "Boundary?",
      header: "",
      options: boundary,
      multiple: false,
    }),
    {
      title: "Boundary?",
      body: "",
      options: ["A".repeat(160), "B"],
    }
  );
});

test("toCallout drops 7 options and lists them in the body", () => {
  const labels = ["A", "B", "C", "D", "E", "F", "G"];
  const options = labels.map((label) => ({ label, description: "" }));
  const callout = toCallout({
    question: "Seven?",
    header: "",
    options,
    multiple: false,
  });
  assert.deepEqual(callout, {
    title: "Seven?",
    body: labels.map((label) => `- **${label}**`).join("\n"),
  });
  assert.equal("options" in callout, false);
});

test("toCallout drops a 161-character label and lists the choices", () => {
  const longLabel = "A".repeat(161);
  const callout = toCallout({
    question: "Long?",
    header: "",
    options: [
      { label: longLabel, description: "" },
      { label: "B", description: "" },
    ],
    multiple: false,
  });
  assert.deepEqual(callout, {
    title: "Long?",
    body: `- **${longLabel}**\n- **B**`,
  });
  assert.equal("options" in callout, false);
});

test("toCallout drops duplicate labels in different case and labels with line breaks", () => {
  const duplicate = toCallout({
    question: "Color?",
    header: "",
    options: [
      { label: "Red", description: "" },
      { label: "red", description: "" },
    ],
    multiple: false,
  });
  assert.deepEqual(duplicate, {
    title: "Color?",
    body: "- **Red**\n- **red**",
  });
  assert.equal("options" in duplicate, false);

  const lineBreak = toCallout({
    question: "Color?",
    header: "",
    options: [
      { label: "Re\nd", description: "" },
      { label: "Blue", description: "" },
    ],
    multiple: false,
  });
  assert.deepEqual(lineBreak, {
    title: "Color?",
    body: "- **Re\nd**\n- **Blue**",
  });
  assert.equal("options" in lineBreak, false);
});

test("toCallout truncates a 250-character question and puts it at the top of the body", () => {
  const longQuestion = "Q".repeat(250);
  const callout = toCallout({
    question: longQuestion,
    header: "",
    options: [
      { label: "Red", description: "Warm" },
      { label: "Blue", description: "" },
    ],
    multiple: false,
  });
  assert.equal(callout.title, "Q".repeat(199) + "…");
  assert.equal(callout.title.length, 200);
  assert.equal(callout.body, longQuestion + "\n- **Red**: Warm");
  assert.deepEqual(callout.options, ["Red", "Blue"]);
});

test("toCallout collapses line breaks in the title", () => {
  assert.deepEqual(
    toCallout({
      question: "First line\nsecond line",
      header: "",
      options: [],
      multiple: false,
    }),
    { title: "First line second line", body: "" }
  );
});

test("toCallout keeps multiple only when options are kept", () => {
  assert.deepEqual(
    toCallout({
      question: "Which?",
      header: "",
      options: [
        { label: "Red", description: "" },
        { label: "Blue", description: "" },
      ],
      multiple: true,
    }),
    {
      title: "Which?",
      body: "",
      options: ["Red", "Blue"],
      multiple: true,
    }
  );

  const dropped = toCallout({
    question: "Which?",
    header: "",
    options: ["A", "B", "C", "D", "E", "F", "G"].map((label) => ({
      label,
      description: "",
    })),
    multiple: true,
  });
  assert.equal("multiple" in dropped, false);
  assert.equal("options" in dropped, false);
});

test("toCallout skips descriptions that repeat the label", () => {
  assert.deepEqual(
    toCallout({
      question: "Which?",
      header: "",
      options: [
        { label: "Red", description: " red " },
        { label: "Blue", description: "Blue" },
      ],
      multiple: false,
    }),
    { title: "Which?", body: "", options: ["Red", "Blue"] }
  );

  assert.deepEqual(
    toCallout({
      question: "Which?",
      header: "",
      options: [
        { label: "Red", description: "" },
        { label: "Blue", description: "   " },
      ],
      multiple: false,
    }),
    { title: "Which?", body: "", options: ["Red", "Blue"] }
  );
});

function makeFakeHc() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ask-callouts-"));
  const binDir = path.join(dir, "bin");
  fs.mkdirSync(binDir);
  const hcPath = path.join(binDir, "hc");
  fs.writeFileSync(
    hcPath,
    [
      "#!/bin/sh",
      'if [ -n "$FAKE_HC_LOG" ]; then',
      '  echo "$*" >> "$FAKE_HC_LOG"',
      "fi",
      'case "$FAKE_HC_MODE" in',
      "  lead)",
      '    printf \'{"parent":null}\\n\'',
      "    ;;",
      "  delegate)",
      '    printf \'{"parent":"t115"}\\n\'',
      "    ;;",
      "  bad)",
      '    printf \'not json\\n\'',
      "    ;;",
      "  *)",
      "    exit 1",
      "    ;;",
      "esac",
      "",
    ].join("\n"),
    { mode: 0o755 }
  );
  return { dir, binDir, logPath: path.join(dir, "hc.log") };
}

function hookEnv(fake, port, extra = {}) {
  const env = { ...process.env };
  delete env.HC_TERMINAL_ID;
  delete env.CALLOUTS_HOOK_LOG;
  delete env.FAKE_HC_MODE;
  delete env.FAKE_HC_LOG;
  env.PATH = fake.binDir + ":" + (env.PATH || "");
  env.MC_KANBAN_PORT = String(port);
  env.FAKE_HC_LOG = fake.logPath;
  return { ...env, ...extra };
}

function runHook(harness, input, env) {
  return new Promise((resolve, reject) => {
    const args = harness === undefined ? [SCRIPT_PATH] : [SCRIPT_PATH, harness];
    const child = spawn(process.execPath, args, { env });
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
    child.stdin.end(typeof input === "string" ? input : JSON.stringify(input));
  });
}

async function unusedPort() {
  for (;;) {
    const server = http.createServer();
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = server.address().port;
    await new Promise((resolve) => server.close(resolve));
    if (port !== 4317) return port;
  }
}

function startKanban(options = {}) {
  const requests = [];
  let nextId = options.firstId ?? 12;
  const server = http.createServer((req, res) => {
    let raw = "";
    req.setEncoding("utf8");
    req.on("data", (chunk) => {
      raw += chunk;
    });
    req.on("end", () => {
      let body = null;
      try {
        body = raw ? JSON.parse(raw) : null;
      } catch {
        body = raw;
      }
      const index = requests.length + 1;
      requests.push({
        method: req.method,
        url: req.url,
        headers: req.headers,
        body,
      });
      if (options.failAt && index >= options.failAt) {
        res.writeHead(500, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: { code: "internal", message: "boom" } }));
        return;
      }
      const id = nextId++;
      res.writeHead(201, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          id,
          kind: "decision",
          agent: body && body.agent,
          card: null,
          title: body && body.title,
          body: body && body.body,
          created_at: 0,
          read_at: null,
          closed_at: null,
          answer: null,
          options: body && body.options ? body.options : null,
          multiple: Boolean(body && body.multiple),
        })
      );
    });
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      resolve({
        port: server.address().port,
        requests,
        close: () =>
          new Promise((resolveClose) => {
            server.close(() => resolveClose());
            server.closeAllConnections?.();
          }),
      });
    });
  });
}

function claudeQuestionsInput() {
  return {
    tool_name: "AskUserQuestion",
    tool_input: {
      questions: [
        {
          question: "Which color?",
          header: "Color",
          options: [
            { label: "Red", description: "The warm one" },
            { label: "Blue", description: "The cool one" },
          ],
          multiSelect: false,
        },
        {
          question: "Which sizes?",
          header: "Sizes",
          options: [
            { label: "Small", description: "" },
            { label: "Large", description: "" },
          ],
          multiSelect: true,
        },
      ],
    },
  };
}

test("end to end: Claude lead posts and denies in the Claude hook format", async () => {
  const fake = makeFakeHc();
  const kanban = await startKanban();
  try {
    const env = hookEnv(fake, kanban.port, {
      HC_TERMINAL_ID: "t42",
      FAKE_HC_MODE: "lead",
    });
    const result = await runHook("claude", claudeQuestionsInput(), env);
    assert.equal(result.status, 0);
    assert.deepEqual(JSON.parse(result.stdout), {
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason:
          "Your questions went to the user's Inbox as decisions #12 and #13. End your turn now. Each answer will arrive as a message.",
      },
    });
    assert.equal(result.stderr, "");
    assert.equal(fs.readFileSync(fake.logPath, "utf8"), "get t42 --json\n");

    assert.equal(kanban.requests.length, 2);
    assert.equal(kanban.requests[0].method, "POST");
    assert.equal(kanban.requests[0].url, "/callouts");
    assert.equal(
      kanban.requests[0].headers["content-type"],
      "application/json"
    );
    assert.deepEqual(kanban.requests[0].body, {
      kind: "decision",
      agent: "t42",
      title: "Which color?",
      body: "- **Red**: The warm one\n- **Blue**: The cool one",
      options: ["Red", "Blue"],
    });
    assert.deepEqual(kanban.requests[1].body, {
      kind: "decision",
      agent: "t42",
      title: "Which sizes?",
      body: "",
      options: ["Small", "Large"],
      multiple: true,
    });
  } finally {
    await kanban.close();
    fs.rmSync(fake.dir, { recursive: true, force: true });
  }
});

test("end to end: Codex lead posts one decision and uses the same deny format", async () => {
  const fake = makeFakeHc();
  const kanban = await startKanban();
  try {
    const env = hookEnv(fake, kanban.port, {
      HC_TERMINAL_ID: "t42",
      FAKE_HC_MODE: "lead",
    });
    const input = {
      tool_name: "request_user_input",
      tool_input: {
        questions: [
          {
            id: "q1",
            header: "Color",
            question: "Which color?",
            options: [
              { label: "Red", description: "The warm one" },
              { label: "Blue", description: "" },
            ],
          },
        ],
      },
    };
    const result = await runHook("codex", input, env);
    assert.equal(result.status, 0);
    assert.deepEqual(JSON.parse(result.stdout), {
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason:
          "Your questions went to the user's Inbox as decision #12. End your turn now. Each answer will arrive as a message.",
      },
    });
    assert.equal(kanban.requests.length, 1);
    assert.deepEqual(kanban.requests[0].body, {
      kind: "decision",
      agent: "t42",
      title: "Which color?",
      body: "- **Red**: The warm one",
      options: ["Red", "Blue"],
    });
  } finally {
    await kanban.close();
    fs.rmSync(fake.dir, { recursive: true, force: true });
  }
});

test("end to end: Antigravity lead posts and denies in the Antigravity format", async () => {
  const fake = makeFakeHc();
  const kanban = await startKanban();
  try {
    const env = hookEnv(fake, kanban.port, {
      HC_TERMINAL_ID: "t42",
      FAKE_HC_MODE: "lead",
    });
    const input = {
      toolCall: {
        id: "call1",
        name: "ask_question",
        args: {
          questions: [
            {
              question: "Which color?",
              options: ["Red", "Blue"],
              is_multi_select: false,
            },
            {
              question: "Which sizes?",
              options: ["S", "M"],
              is_multi_select: true,
            },
          ],
        },
      },
      conversationId: "c1",
      cwd: "/tmp",
    };
    const result = await runHook("antigravity", input, env);
    assert.equal(result.status, 0);
    assert.deepEqual(JSON.parse(result.stdout), {
      decision: "deny",
      reason:
        "Your questions went to the user's Inbox as decisions #12 and #13. End your turn now. Each answer will arrive as a message.",
    });
    assert.equal(kanban.requests.length, 2);
    assert.deepEqual(kanban.requests[0].body, {
      kind: "decision",
      agent: "t42",
      title: "Which color?",
      body: "",
      options: ["Red", "Blue"],
    });
    assert.deepEqual(kanban.requests[1].body, {
      kind: "decision",
      agent: "t42",
      title: "Which sizes?",
      body: "",
      options: ["S", "M"],
      multiple: true,
    });
  } finally {
    await kanban.close();
    fs.rmSync(fake.dir, { recursive: true, force: true });
  }
});

test("end to end: a delegate is denied with its parent in each deny format", async () => {
  const fake = makeFakeHc();
  const kanban = await startKanban();
  try {
    const env = hookEnv(fake, kanban.port, {
      HC_TERMINAL_ID: "t42",
      FAKE_HC_MODE: "delegate",
    });
    const claude = await runHook("claude", claudeQuestionsInput(), env);
    assert.equal(claude.status, 0);
    assert.deepEqual(JSON.parse(claude.stdout), {
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason: DELEGATE_REASON,
      },
    });

    const antigravity = await runHook(
      "antigravity",
      {
        toolCall: {
          name: "ask_question",
          args: {
            questions: [
              {
                question: "Which color?",
                options: ["Red", "Blue"],
                is_multi_select: false,
              },
            ],
          },
        },
      },
      env
    );
    assert.equal(antigravity.status, 0);
    assert.deepEqual(JSON.parse(antigravity.stdout), {
      decision: "deny",
      reason: DELEGATE_REASON,
    });
    assert.equal(kanban.requests.length, 0);
    assert.equal(
      fs.readFileSync(fake.logPath, "utf8"),
      "get t42 --json\nget t42 --json\n"
    );
  } finally {
    await kanban.close();
    fs.rmSync(fake.dir, { recursive: true, force: true });
  }
});

test("end to end: an unreachable server allows in each allow format", async () => {
  const fake = makeFakeHc();
  const port = await unusedPort();
  try {
    const env = hookEnv(fake, port, {
      HC_TERMINAL_ID: "t42",
      FAKE_HC_MODE: "lead",
    });
    const claude = await runHook("claude", claudeQuestionsInput(), env);
    assert.equal(claude.status, 0);
    assert.equal(claude.stdout, "");

    const antigravity = await runHook(
      "antigravity",
      {
        toolCall: {
          name: "ask_question",
          args: {
            questions: [
              { question: "Which color?", options: ["Red", "Blue"] },
            ],
          },
        },
      },
      env
    );
    assert.equal(antigravity.status, 0);
    assert.deepEqual(JSON.parse(antigravity.stdout), {});
    assert.equal(fs.readFileSync(fake.logPath, "utf8"), "get t42 --json\nget t42 --json\n");
  } finally {
    fs.rmSync(fake.dir, { recursive: true, force: true });
  }
});

test("end to end: a failed second post denies naming the posted decision", async () => {
  const fake = makeFakeHc();
  const kanban = await startKanban({ failAt: 2 });
  try {
    const env = hookEnv(fake, kanban.port, {
      HC_TERMINAL_ID: "t42",
      FAKE_HC_MODE: "lead",
    });
    const result = await runHook("claude", claudeQuestionsInput(), env);
    assert.equal(result.status, 0);
    assert.deepEqual(JSON.parse(result.stdout), {
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason:
          "Your question went to the user's Inbox as decision #12. Post the rest with post_callout.",
      },
    });
    assert.equal(kanban.requests.length, 2);
  } finally {
    await kanban.close();
    fs.rmSync(fake.dir, { recursive: true, force: true });
  }
});

test("end to end: unset HC_TERMINAL_ID allows without calling hc or kanban", async () => {
  const fake = makeFakeHc();
  const kanban = await startKanban();
  try {
    const env = hookEnv(fake, kanban.port, { FAKE_HC_MODE: "lead" });
    const claude = await runHook("claude", claudeQuestionsInput(), env);
    assert.equal(claude.status, 0);
    assert.equal(claude.stdout, "");

    const antigravity = await runHook(
      "antigravity",
      {
        toolCall: {
          name: "ask_question",
          args: {
            questions: [{ question: "Which color?", options: ["Red", "Blue"] }],
          },
        },
      },
      env
    );
    assert.equal(antigravity.status, 0);
    assert.deepEqual(JSON.parse(antigravity.stdout), {});
    assert.equal(kanban.requests.length, 0);
    assert.equal(fs.existsSync(fake.logPath), false);
  } finally {
    await kanban.close();
    fs.rmSync(fake.dir, { recursive: true, force: true });
  }
});

test("end to end: hc failing allows and malformed input always exits 0 and allows", async () => {
  const fake = makeFakeHc();
  const kanban = await startKanban();
  try {
    const env = hookEnv(fake, kanban.port, {
      HC_TERMINAL_ID: "t42",
      FAKE_HC_MODE: "fail",
    });
    const failedHc = await runHook("claude", claudeQuestionsInput(), env);
    assert.equal(failedHc.status, 0);
    assert.equal(failedHc.stdout, "");

    const malformedClaude = await runHook(
      "claude",
      "{not json",
      hookEnv(fake, kanban.port, { HC_TERMINAL_ID: "t42", FAKE_HC_MODE: "lead" })
    );
    assert.equal(malformedClaude.status, 0);
    assert.equal(malformedClaude.stdout, "");

    const malformedAntigravity = await runHook(
      "antigravity",
      "{not json",
      hookEnv(fake, kanban.port, { HC_TERMINAL_ID: "t42", FAKE_HC_MODE: "lead" })
    );
    assert.equal(malformedAntigravity.status, 0);
    assert.deepEqual(JSON.parse(malformedAntigravity.stdout), {});

    const otherTool = await runHook(
      "claude",
      { tool_name: "Bash", tool_input: { command: "ls" } },
      hookEnv(fake, kanban.port, { HC_TERMINAL_ID: "t42", FAKE_HC_MODE: "lead" })
    );
    assert.equal(otherTool.status, 0);
    assert.equal(otherTool.stdout, "");
    assert.equal(kanban.requests.length, 0);
  } finally {
    await kanban.close();
    fs.rmSync(fake.dir, { recursive: true, force: true });
  }
});

test("parseQuestions reads Codex's async question tool", () => {
  // Input seen live from Codex 0.178 on 2026-12-18.
  const input = {
    tool_name: "request_user_input_async",
    tool_input: {
      questions: [{ title: "Smoke test: which colour?", options: ["Red", "Blue"] }],
    },
  };
  assert.deepEqual(parseQuestions("codex", input), [
    {
      question: "Smoke test: which colour?",
      header: "",
      options: [
        { label: "Red", description: "" },
        { label: "Blue", description: "" },
      ],
      multiple: false,
    },
  ]);
  assert.deepEqual(toCallout(parseQuestions("codex", input)[0]), {
    title: "Smoke test: which colour?",
    body: "",
    options: ["Red", "Blue"],
  });
});

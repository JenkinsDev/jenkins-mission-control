// PreToolUse hook that turns a lead agent's native question tool into
// decision callouts, and points a delegate's questions at its lead.
// It never uses a model and always exits 0. Any error allows the tool call.

import { execFile } from "node:child_process";
import fs from "node:fs";
import { pathToFileURL } from "node:url";

const TOOL_NAMES = {
  claude: "AskUserQuestion",
  codex: "request_user_input",
  antigravity: "ask_question",
};
const CODEX_ASYNC = "request_user_input_async";

// Set CALLOUTS_HOOK_LOG to a file path to see what the hook decided.
function trace(text) {
  const file = process.env.CALLOUTS_HOOK_LOG;
  if (!file) return;
  try {
    fs.appendFileSync(file, new Date().toISOString() + " " + text + "\n");
  } catch {
    // Tracing must never affect the hook.
  }
}

function text(value) {
  return typeof value === "string" ? value : "";
}

function parseObjectOptions(value) {
  if (!Array.isArray(value)) return [];
  return value.map((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      return { label: "", description: "" };
    }
    return { label: text(item.label), description: text(item.description) };
  });
}

function parseStringOptions(value) {
  if (!Array.isArray(value)) return [];
  return value.map((item) => ({
    label: typeof item === "string" ? item : "",
    description: "",
  }));
}

function questionsFrom(container) {
  if (!container || typeof container !== "object") return [];
  return Array.isArray(container.questions) ? container.questions : [];
}

export function parseQuestions(harness, input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;

  if (harness === "claude") {
    if (input.tool_name !== TOOL_NAMES.claude) return null;
    const questions = questionsFrom(input.tool_input);
    return questions.map((item) => {
      const question = item && typeof item === "object" ? item : {};
      return {
        question: text(question.question),
        header: text(question.header),
        options: parseObjectOptions(question.options),
        multiple: question.multiSelect === true,
      };
    });
  }

  if (harness === "codex") {
    // Codex has a waiting tool and an async one. The async one sends
    // {title, options: [string]} instead of {question, header, options: [{label}]}.
    if (input.tool_name !== TOOL_NAMES.codex && input.tool_name !== CODEX_ASYNC) return null;
    const questions = questionsFrom(input.tool_input);
    return questions.map((item) => {
      const question = item && typeof item === "object" ? item : {};
      const options = Array.isArray(question.options) ? question.options : [];
      return {
        question: text(question.question) || text(question.title),
        header: text(question.header),
        options: options.every((option) => typeof option === "string")
          ? parseStringOptions(options)
          : parseObjectOptions(options),
        multiple: false,
      };
    });
  }

  if (harness === "antigravity") {
    const toolCall = input.toolCall;
    if (
      !toolCall ||
      typeof toolCall !== "object" ||
      Array.isArray(toolCall) ||
      toolCall.name !== TOOL_NAMES.antigravity
    ) {
      return null;
    }
    const questions = questionsFrom(toolCall.args);
    return questions.map((item) => {
      const question = item && typeof item === "object" ? item : {};
      return {
        question: text(question.question),
        header: "",
        options: parseStringOptions(question.options),
        multiple: question.is_multi_select === true,
      };
    });
  }

  return null;
}

function delegateReason(parent) {
  return `Don't use a question tool here. Send your questions to your lead with hc send ${parent} "<questions>" and wait; the answer will arrive as a message.`;
}

export function decide({ terminal, parent, questions }) {
  if (!Array.isArray(questions) || questions.length === 0) {
    return { action: "allow" };
  }
  if (typeof terminal !== "string" || terminal.length === 0) {
    return { action: "allow" };
  }
  if (parent === undefined) {
    return { action: "allow" };
  }
  if (typeof parent === "string") {
    return { action: "deny", reason: delegateReason(parent) };
  }
  if (parent === null) {
    return { action: "post" };
  }
  return { action: "allow" };
}

function flatLine(value) {
  return String(value).replace(/\s*[\r\n]+\s*/g, " ").trim();
}

function describeMoreThanLabel(label, description) {
  if (typeof description !== "string") return "";
  const flat = flatLine(description);
  if (flat.length === 0) return "";
  if (flat.toLowerCase() === label.toLowerCase()) return "";
  return flat;
}

function validOptions(options) {
  if (!Array.isArray(options)) return null;
  if (options.length < 2 || options.length > 6) return null;
  const labels = [];
  const seen = new Set();
  for (const option of options) {
    const rawLabel =
      option && typeof option === "object" && typeof option.label === "string"
        ? option.label
        : "";
    const label = rawLabel.trim();
    if (label.length < 1 || label.length > 160) return null;
    if (/[\r\n]/.test(label)) return null;
    const key = label.toLowerCase();
    if (seen.has(key)) return null;
    seen.add(key);
    labels.push(label);
  }
  return labels;
}

export function toCallout(question) {
  const item = question && typeof question === "object" ? question : {};
  const rawQuestion = text(item.question);
  const titleLine = flatLine(rawQuestion) || flatLine(text(item.header));
  const truncated = titleLine.length > 200;
  const title = truncated ? titleLine.slice(0, 199) + "…" : titleLine;

  const options = Array.isArray(item.options) ? item.options : [];
  const keptLabels = validOptions(options);
  const bodyParts = [];

  if (truncated) {
    bodyParts.push(rawQuestion.trim());
  }

  if (keptLabels) {
    options.forEach((option, index) => {
      const label = keptLabels[index];
      const description =
        option && typeof option === "object" ? option.description : "";
      const extra = describeMoreThanLabel(label, description);
      if (extra) bodyParts.push(`- **${label}**: ${extra}`);
    });
  } else {
    for (const option of options) {
      const rawLabel =
        option && typeof option === "object" && typeof option.label === "string"
          ? option.label
          : "";
      const label = rawLabel.trim();
      if (!label) continue;
      const description =
        option && typeof option === "object" ? option.description : "";
      const extra = describeMoreThanLabel(label, description);
      bodyParts.push(extra ? `- **${label}**: ${extra}` : `- **${label}**`);
    }
  }

  const callout = {
    title,
    body: bodyParts.join("\n"),
  };
  if (keptLabels) {
    callout.options = keptLabels;
    if (item.multiple === true) callout.multiple = true;
  }
  return callout;
}

export async function getParent(terminal) {
  return new Promise((resolve) => {
    execFile(
      "hc",
      ["get", terminal, "--json"],
      { timeout: 2000 },
      (error, stdout) => {
        if (error) {
          resolve(undefined);
          return;
        }
        try {
          const info = JSON.parse(stdout);
          if (!info || typeof info !== "object") {
            resolve(undefined);
            return;
          }
          if (info.parent === null) {
            resolve(null);
            return;
          }
          if (typeof info.parent === "string") {
            resolve(info.parent);
            return;
          }
          resolve(undefined);
        } catch {
          resolve(undefined);
        }
      }
    );
  });
}

async function postCallout(port, agent, callout) {
  let response;
  try {
    response = await fetch(`http://127.0.0.1:${port}/callouts`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ kind: "decision", agent, ...callout }),
      signal: AbortSignal.timeout(2000),
    });
  } catch {
    return null;
  }
  if (!response.ok) return null;
  try {
    const data = await response.json();
    if (!data || typeof data.id !== "number" || !Number.isInteger(data.id)) {
      return null;
    }
    return data.id;
  } catch {
    return null;
  }
}

function decisionList(ids) {
  if (ids.length === 1) return "decision #" + ids[0];
  const earlier = ids
    .slice(0, -1)
    .map((id) => "#" + id)
    .join(", ");
  return `decisions ${earlier} and #${ids[ids.length - 1]}`;
}

function allPostedReason(ids) {
  return `Your questions went to the user's Inbox as ${decisionList(
    ids
  )}. End your turn now. Each answer will arrive as a message.`;
}

function partialReason(ids) {
  const subject =
    ids.length === 1 ? "Your question went" : "Your questions went";
  return `${subject} to the user's Inbox as ${decisionList(
    ids
  )}. Post the rest with post_callout.`;
}

function allow(harness) {
  if (harness === "antigravity") process.stdout.write("{}\n");
}

function deny(harness, reason) {
  if (harness === "antigravity") {
    process.stdout.write(
      JSON.stringify({ decision: "deny", reason }) + "\n"
    );
    return;
  }
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason: reason,
      },
    }) + "\n"
  );
}

export async function main(argv = process.argv) {
  const harness = argv[2];
  try {
    const raw = fs.readFileSync(0, "utf8");
    const input = JSON.parse(raw);
    const questions = parseQuestions(harness, input);
    if (!questions || questions.length === 0) {
      trace("not the question tool or no questions: " + String(input?.tool_name ?? input?.toolCall?.name));
      allow(harness);
      return;
    }

    const agent = process.env.HC_TERMINAL_ID;
    const terminal = typeof agent === "string" && agent.length > 0 ? agent : null;
    if (!terminal) {
      trace("no HC_TERMINAL_ID");
      allow(harness);
      return;
    }

    const parent = await getParent(terminal);
    const result = decide({ terminal, parent, questions });
    if (result.action === "allow") {
      trace("allowed: parent=" + String(parent));
      allow(harness);
      return;
    }
    if (result.action === "deny") {
      trace("denied delegate to " + parent);
      deny(harness, result.reason);
      return;
    }

    const port = process.env.MC_KANBAN_PORT || "4317";
    const ids = [];
    for (const question of questions) {
      const id = await postCallout(port, terminal, toCallout(question));
      if (id === null) {
        if (ids.length === 0) {
          trace("first callout post failed; allowing");
          allow(harness);
        } else {
          trace("callout post failed after " + ids.join(","));
          deny(harness, partialReason(ids));
        }
        return;
      }
      ids.push(id);
    }
    trace("posted decisions " + ids.join(","));
    deny(harness, allPostedReason(ids));
  } catch (error) {
    trace("error: " + (error && error.message));
    allow(harness);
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

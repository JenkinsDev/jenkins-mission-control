import type { OutboxItem } from "../../core/outbox.ts";
import type { ChatItem, ToolInfo, Terminal } from "../../core/protocol.ts";

/**
 * One row of the chat list. Everything the agent does between two messages to it is a turn,
 * drawn as one card: a `head` row opens the card and the turn's rows follow it with `card`
 * set. `end` marks the row that closes the card. Each row stays its own list cell, so long
 * turns are still virtualised.
 */
export type ChatEntry =
  | { type: "item"; key: string; item: ChatItem; card: boolean; end: boolean }
  | { type: "tools"; key: string; items: ChatItem[]; summary: string; card: boolean; end: boolean }
  | { type: "head"; key: string; at: number }
  | { type: "outbox"; key: string; item: OutboxItem };

/** Messages to the agent: yours, and other agents'. They sit outside the turn cards. */
function opensTurn(item: ChatItem): boolean {
  return item.kind === "user" || item.kind === "agent" || item.kind === "notice";
}

type ToolCategory = "read" | "edited" | "ran" | "other";

const READ_NAMES = new Set([
  "read",
  "read_file",
  "glob",
  "grep",
  "search",
  "list_dir",
  "ls",
  "find",
  "view",
  "view_image",
]);
const EDIT_NAMES = new Set([
  "edit",
  "write",
  "multiedit",
  "notebookedit",
  "create",
  "update",
  "apply_patch",
]);
const RUN_NAMES = new Set(["bash", "shell", "exec", "run", "command", "terminal"]);

function categoryOf(tool: ToolInfo): ToolCategory {
  const name = (tool.name ?? "").trim().toLowerCase();
  const title = (tool.title ?? "").trim().toLowerCase();
  if (
    READ_NAMES.has(name) ||
    title.startsWith("read ") ||
    title.startsWith("read\n") ||
    title === "read" ||
    title.startsWith("listed files") ||
    title.startsWith("searched for ")
  ) {
    return "read";
  }
  if (
    EDIT_NAMES.has(name) ||
    title.startsWith("edit") ||
    title.startsWith("wrote ") ||
    title.startsWith("updated ") ||
    title.startsWith("created ")
  ) {
    return "edited";
  }
  if (
    RUN_NAMES.has(name) ||
    title.startsWith("ran ") ||
    title.startsWith("run ") ||
    title === "ran"
  ) {
    return "ran";
  }
  return "other";
}

function plural(count: number, one: string, many: string): string {
  return count === 1 ? one : many;
}

export function summariseToolRun(tools: ChatItem[]): string {
  let read = 0;
  let edited = 0;
  let ran = 0;
  let other = 0;
  for (const item of tools) {
    if (!item.tool) continue;
    const category = categoryOf(item.tool);
    if (category === "read") read += 1;
    else if (category === "edited") edited += 1;
    else if (category === "ran") ran += 1;
    else other += 1;
  }
  const parts: string[] = [];
  if (read > 0) parts.push(`Read ${read} ${plural(read, "file", "files")}`);
  if (edited > 0) parts.push(`edited ${edited}`);
  if (ran > 0) parts.push(`ran ${ran} ${plural(ran, "command", "commands")}`);
  if (other > 0) parts.push(`${other} ${plural(other, "step", "steps")}`);
  if (parts.length === 0) return `${tools.length} tools`;
  const first = parts[0];
  parts[0] = first.charAt(0).toUpperCase() + first.slice(1);
  return parts.join(", ");
}

export function buildEntries(
  items: ChatItem[],
  outbox: OutboxItem[],
  environment: string,
  terminal: string,
): ChatEntry[] {
  const entries: ChatEntry[] = [];
  let tools: ChatItem[] = [];
  // The turn's last row so far, which closes the card if nothing follows it.
  let lastInTurn: { end: boolean } | null = null;

  const pushInTurn = (first: ChatItem, entry: Extract<ChatEntry, { card: boolean }>) => {
    if (!lastInTurn) entries.push({ type: "head", key: `h:${first.id}`, at: first.at });
    entries.push(entry);
    lastInTurn = entry;
  };
  const closeTurn = () => {
    if (lastInTurn) lastInTurn.end = true;
    lastInTurn = null;
  };

  const flushTools = () => {
    if (tools.length === 1) {
      const single = tools[0];
      pushInTurn(single, { type: "item", key: `i:${single.id}`, item: single, card: true, end: false });
    } else if (tools.length > 1) {
      pushInTurn(tools[0], {
        type: "tools",
        key: `t:${tools[0].id}`,
        items: tools,
        summary: summariseToolRun(tools),
        card: true,
        end: false,
      });
    }
    tools = [];
  };

  for (const item of items) {
    if (item.kind === "tool" && item.tool) {
      tools.push(item);
      continue;
    }
    flushTools();
    if (opensTurn(item)) {
      closeTurn();
      entries.push({ type: "item", key: `i:${item.id}`, item, card: false, end: false });
    } else {
      pushInTurn(item, { type: "item", key: `i:${item.id}`, item, card: true, end: false });
    }
  }
  flushTools();
  closeTurn();

  const pending = outbox
    .filter((item) => item.environment === environment && item.terminal === terminal)
    .slice()
    .sort((a, b) => a.createdAt - b.createdAt);
  for (const item of pending) {
    entries.push({ type: "outbox", key: `o:${item.clientId}`, item });
  }
  return entries;
}

/**
 * Questions the next message would answer. Anything the user has said since, or is
 * about to send, closes them.
 */
export function openQuestions(items: ChatItem[], pending: boolean): ChatItem[] {
  if (pending) return [];
  const open: ChatItem[] = [];
  for (let at = items.length - 1; at >= 0; at -= 1) {
    const item = items[at];
    if (item.kind === "user") break;
    const question = item.question;
    if (question?.reply === "message" && Object.keys(question.answers ?? {}).length === 0) {
      open.unshift(item);
    }
  }
  return open;
}

/** The message that answers them: the choice alone, or each question with its choice. */
export function answerText(answers: { question: string; label: string }[]): string {
  if (answers.length === 1) return answers[0].label;
  return answers.map(({ question, label }) => `${question}\n${label}`).join("\n\n");
}

export function countHelpers(terminals: Terminal[], address: string): number {
  const children = new Map<string, string[]>();
  for (const terminal of terminals) {
    if (!terminal.parent) continue;
    const list = children.get(terminal.parent);
    if (list) list.push(terminal.address);
    else children.set(terminal.parent, [terminal.address]);
  }
  const seen = new Set<string>([address]);
  const queue = [address];
  let count = 0;
  while (queue.length > 0) {
    const current = queue.shift() as string;
    for (const child of children.get(current) ?? []) {
      if (seen.has(child)) continue;
      seen.add(child);
      count += 1;
      queue.push(child);
    }
  }
  return count;
}

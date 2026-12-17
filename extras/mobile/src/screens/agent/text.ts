import type { Terminal } from "../../core/protocol.ts";

export type StopResult =
  | { ok: true; note: string | null }
  | { ok: false; error: string };

export function cleanTitle(title: string | null | undefined): string {
  return (title ?? "")
    .replace(/^[^\p{L}\p{N}]+/u, "")
    .replace(/^OC \| /, "")
    .trim();
}

export function agentName(
  terminal: Terminal | undefined,
  tabName: string | undefined,
): string {
  if (!terminal) return tabName || "Agent";
  return (
    terminal.name ||
    cleanTitle(terminal.title) ||
    terminal.program ||
    tabName ||
    terminal.address
  );
}

/** Name, then cleaned title, then program, then the address. */
export function terminalLabel(
  terminal: Terminal | undefined,
  address: string,
): string {
  if (!terminal) return address;
  return (
    terminal.name ||
    cleanTitle(terminal.title) ||
    terminal.program ||
    address
  );
}

export function formatAge(at: number | null | undefined, now: number): string {
  if (!at) return "";
  const seconds = Math.max(0, (now - at) / 1000);
  if (seconds < 60) return "now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h`;
  return `${Math.floor(seconds / 86400)}d`;
}

export function formatLastSeen(seenAt: number | null, now: number): string {
  if (!seenAt) return "Last seen unknown";
  const seconds = Math.max(0, (now - seenAt) / 1000);
  if (seconds < 60) return "Last seen just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `Last seen ${minutes} ${minutes === 1 ? "minute" : "minutes"} ago`;
  const hours = Math.floor(seconds / 3600);
  if (hours < 24) return `Last seen ${hours} ${hours === 1 ? "hour" : "hours"} ago`;
  const days = Math.floor(seconds / 86400);
  return `Last seen ${days} ${days === 1 ? "day" : "days"} ago`;
}

export function errorMessage(err: unknown): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === "string" && err) return err;
  if (err && typeof err === "object") {
    const message = (err as { message?: unknown }).message;
    if (typeof message === "string" && message) return message;
  }
  return "Request failed";
}

export function closeConfirmTitle(name: string): string {
  return `Close ${name}?`;
}

export function closeConfirmMessage(helperCount: number): string {
  const helpers =
    helperCount > 0
      ? ` and its ${helperCount} ${helperCount === 1 ? "helper" : "helpers"}`
      : "";
  return `This ends it${helpers}. It can't be undone.`;
}

export function answerLabels(
  answer: string | string[] | null | undefined,
): string[] {
  if (answer === null || answer === undefined) return [];
  if (Array.isArray(answer)) return answer.filter((value) => typeof value === "string");
  return typeof answer === "string" ? [answer] : [];
}

const PROGRAM_LABELS: Record<string, string> = {
  claude: "Claude",
  codex: "Codex",
  opencode: "OpenCode",
  antigravity: "Antigravity",
  cursor: "Cursor",
  grok: "Grok",
};

/** The name a turn card's head gives the agent's program, or "" when it isn't known. */
export function programLabel(program: string | null | undefined): string {
  const value = (program ?? "").trim().toLowerCase();
  if (!value) return "";
  for (const [key, label] of Object.entries(PROGRAM_LABELS)) {
    if (value.startsWith(key)) return label;
  }
  return "";
}

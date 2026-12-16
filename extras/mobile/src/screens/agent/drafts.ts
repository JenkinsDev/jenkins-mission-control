import { terminalKey } from "../../core/protocol.ts";

const drafts = new Map<string, string>();

export function getAgentDraft(environment: string, terminal: string): string {
  return drafts.get(terminalKey(environment, terminal)) ?? "";
}

export function setAgentDraft(environment: string, terminal: string, text: string): void {
  const key = terminalKey(environment, terminal);
  if (text.length === 0) drafts.delete(key);
  else drafts.set(key, text);
}

export function clearAgentDraft(environment: string, terminal: string): void {
  drafts.delete(terminalKey(environment, terminal));
}

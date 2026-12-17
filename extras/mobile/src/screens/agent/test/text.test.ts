import test from "node:test";
import assert from "node:assert/strict";
import {
  agentName,
  answerLabels,
  cleanTitle,
  closeConfirmMessage,
  closeConfirmTitle,
  errorMessage,
  formatAge,
  formatLastSeen,
  terminalLabel,
} from "../text.ts";
import {
  clearAgentDraft,
  getAgentDraft,
  setAgentDraft,
} from "../drafts.ts";

test("ages and last seen use compact and spoken forms", () => {
  const now = 1_000_000;
  assert.equal(formatAge(now, now), "now");
  assert.equal(formatAge(now - 120_000, now), "2m");
  assert.equal(formatAge(now - 7_200_000, now), "2h");
  assert.equal(formatAge(now - 172_800_000, now), "2d");
  assert.equal(formatLastSeen(now - 40_000, now), "Last seen just now");
  assert.equal(formatLastSeen(now - 2_880_000, now), "Last seen 48 minutes ago");
  assert.equal(formatLastSeen(now - 60_000, now), "Last seen 1 minute ago");
  assert.equal(formatLastSeen(null, now), "Last seen unknown");
});

test("agent names follow the desktop order and strip harness titles", () => {
  assert.equal(cleanTitle("✻ Power analysis"), "Power analysis");
  assert.equal(cleanTitle("OC | Coding"), "Coding");
  const terminal = {
    address: "t1",
    parent: null,
    space: null,
    tab: null,
    name: null,
    title: "✻ Power analysis",
    cwd: "",
    startedAt: null,
    program: "claude",
    template: null,
    status: null,
    since: null,
    cols: null,
    rows: null,
    chat: "claude" as const,
  };
  assert.equal(agentName(terminal, "tab"), "Power analysis");
  assert.equal(agentName({ ...terminal, title: "" }, "tab"), "claude");
  assert.equal(agentName({ ...terminal, title: "", program: null }, "tab"), "tab");
  assert.equal(agentName(undefined, "tab"), "tab");
  assert.equal(terminalLabel(terminal, "t1"), "Power analysis");
  assert.equal(terminalLabel({ ...terminal, title: "", program: "codex" }, "t1"), "codex");
  assert.equal(terminalLabel({ ...terminal, title: "", program: null }, "t1"), "t1");
  assert.equal(terminalLabel(undefined, "t9"), "t9");
});

test("close copy names helpers", () => {
  assert.equal(closeConfirmTitle("Power analysis"), "Close Power analysis?");
  assert.equal(closeConfirmMessage(0), "This ends it. It can't be undone.");
  assert.equal(
    closeConfirmMessage(1),
    "This ends it and its 1 helper. It can't be undone.",
  );
  assert.equal(
    closeConfirmMessage(3),
    "This ends it and its 3 helpers. It can't be undone.",
  );
});

test("answer labels and error messages handle shapes", () => {
  assert.deepEqual(answerLabels(undefined), []);
  assert.deepEqual(answerLabels("A"), ["A"]);
  assert.deepEqual(answerLabels(["A", "B"]), ["A", "B"]);
  assert.equal(errorMessage(new Error("boom")), "boom");
  assert.equal(errorMessage("nope"), "nope");
  assert.equal(errorMessage({ message: "bad" }), "bad");
  assert.equal(errorMessage(null), "Request failed");
});

test("drafts survive a screen leaving and are keyed per agent", () => {
  clearAgentDraft("mac", "t1");
  clearAgentDraft("mac", "t2");
  assert.equal(getAgentDraft("mac", "t1"), "");
  setAgentDraft("mac", "t1", "hello");
  assert.equal(getAgentDraft("mac", "t1"), "hello");
  assert.equal(getAgentDraft("mac", "t2"), "");
  setAgentDraft("mac", "t1", "");
  assert.equal(getAgentDraft("mac", "t1"), "");
});

test("programLabel names the known programs and nothing else", async () => {
  const { programLabel } = await import("../text.ts");
  assert.equal(programLabel("claude-code"), "Claude");
  assert.equal(programLabel("Codex"), "Codex");
  assert.equal(programLabel("opencode-go"), "OpenCode");
  assert.equal(programLabel("fish"), "");
  assert.equal(programLabel(null), "");
});

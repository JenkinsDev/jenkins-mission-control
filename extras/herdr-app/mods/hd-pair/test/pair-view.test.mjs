import test from "node:test";
import assert from "node:assert/strict";
import {
  ERROR_TEXTS,
  classifyPairError,
  codeGroups,
  countdownText,
  errorText,
  formatCountdown,
  isBridgeHealth,
  newPairedDevice,
  pairedDateText,
  qrRuns,
  viewState,
} from "../view.js";

test("code groups split into two groups of five", () => {
  assert.deepEqual(codeGroups("K7QM4XH9TB"), ["K7QM4", "XH9TB"]);
  assert.deepEqual(codeGroups("ABCDEFGHJK"), ["ABCDE", "FGHJK"]);
});

test("countdown text shows minutes and seconds", () => {
  const now = 1700000000000;
  assert.equal(countdownText(now + (9 * 60 + 42) * 1000, now), "Works once. Runs out in 9:42.");
  assert.equal(formatCountdown(now + 500, now), "0:01");
  assert.equal(formatCountdown(now, now), "0:00");
  assert.equal(formatCountdown(now - 5000, now), "0:00");
});

test("qr runs include a 4-module border and join dark runs per row", () => {
  const layout = qrRuns(["11", "01"], 200, 4);
  assert.equal(layout.module, 20);
  assert.equal(layout.side, 200);
  assert.deepEqual(layout.runs, [
    { x: 80, y: 80, w: 40, h: 20 },
    { x: 100, y: 100, w: 20, h: 20 },
  ]);

  const wide = Array.from({ length: 49 }, () => "0".repeat(49));
  wide[0] = "1".repeat(49);
  const big = qrRuns(wide, 300, 4);
  assert.equal(big.module, 5);
  assert.equal(big.side, 285);
  assert.equal(big.runs.length, 1);
  assert.deepEqual(big.runs[0], { x: 20, y: 20, w: 245, h: 5 });
  assert.ok(Number.isInteger(big.module));
});

test("view state picks loading, error, code, paired and stopped screens", () => {
  const now = 1700000000000;
  assert.equal(viewState({ phase: "loading", now }).kind, "loading");
  assert.deepEqual(viewState({ phase: "error", error: "Oops", now }), { kind: "error", message: "Oops" });
  assert.deepEqual(viewState({ phase: "paired", pairedName: "Pixel 9", now }), { kind: "paired", name: "Pixel 9" });
  assert.equal(viewState({ phase: "code", pairing: undefined, expiresAt: now + 60000, now }).kind, "code");
  assert.equal(viewState({ phase: "code", pairing: { expiresAt: now + 60000, locked: false }, expiresAt: now + 60000, now }).kind, "code");

  const expired = viewState({ phase: "code", pairing: { expiresAt: now, locked: false }, expiresAt: now, now });
  assert.equal(expired.kind, "stopped");
  assert.equal(expired.reason, "expired");
  assert.match(expired.message, /run out/);

  const locked = viewState({ phase: "code", pairing: { expiresAt: now + 60000, locked: true }, expiresAt: now + 60000, now });
  assert.equal(locked.kind, "stopped");
  assert.equal(locked.reason, "locked");
  assert.match(locked.message, /too many times/);

  assert.equal(viewState({ phase: "code", pairing: null, expiresAt: now + 60000, now, missingPolls: 1 }).kind, "code");
  const gone = viewState({ phase: "code", pairing: null, expiresAt: now + 60000, now, missingPolls: 2 });
  assert.equal(gone.kind, "stopped");
  assert.equal(gone.reason, "gone");
});

test("a new device paired when pairing is null", () => {
  const known = new Set(["a"]);
  assert.equal(newPairedDevice([{ id: "a", name: "Old" }], known, null), null);
  assert.equal(newPairedDevice([{ id: "a" }, { id: "b", name: "Pixel 9" }], known, { locked: false }), null);
  assert.deepEqual(newPairedDevice([{ id: "a" }, { id: "b", name: "Pixel 9" }], known, null), { id: "b", name: "Pixel 9" });
  assert.equal(newPairedDevice([{ id: "a" }], known, null), null);
});

test("pair errors are put in plain words", () => {
  assert.equal(classifyPairError("Could not find the MagicDNS name for this machine."), "magicdns");
  assert.equal(classifyPairError("Could not read Tailscale status (not-running)."), "tailscale");
  assert.equal(classifyPairError("Could not find the Tailscale login that owns this machine."), "tailscale");
  assert.equal(classifyPairError("something else"), "generic");
  assert.equal(errorText("magicdns"), ERROR_TEXTS.magicdns);
  assert.match(errorText("bridge"), /phone bridge isn't running/);
  assert.match(errorText("bridge"), /\.\/install\.sh/);
  assert.match(errorText("node"), /Node 24/);
  assert.match(errorText("tailscale"), /Tailscale isn't running/);
  assert.equal(isBridgeHealth({ name: "mc-bridge", version: "0.1.0" }), true);
  assert.equal(isBridgeHealth({ name: "something-else" }), false);
  assert.equal(isBridgeHealth(null), false);
});

test("paired date text uses today, yesterday and dates", () => {
  const now = new Date(2026, 11, 16, 18, 0, 0).getTime();
  assert.equal(pairedDateText(new Date(2026, 11, 16, 15, 40, 0).getTime(), now), "Paired today at 15:40");
  assert.equal(pairedDateText(new Date(2026, 11, 15, 9, 5, 0).getTime(), now), "Paired yesterday at 09:05");
  assert.equal(pairedDateText(new Date(2026, 0, 5, 9, 5, 0).getTime(), now), "Paired Jan 5 at 09:05");
  assert.equal(pairedDateText(new Date(2025, 11, 31, 9, 5, 0).getTime(), now), "Paired Dec 31, 2025");
});

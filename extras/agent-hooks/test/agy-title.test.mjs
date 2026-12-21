import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const at = (relative) => fileURLToPath(new URL(relative, import.meta.url));
const title = (input) => execFileSync("node", [at("../agy-title.mjs")], { input, encoding: "utf8" });

test("prints the conversation title on one line", () => {
  assert.equal(title(JSON.stringify({ conversation_title: " Fix the\nlogin page " })), "Fix the login page");
});

test("prints nothing without a title or with bad input", () => {
  assert.equal(title(JSON.stringify({ conversation_id: "" })), "");
  assert.equal(title("not json"), "");
});

test("the installer adds the title block once and keeps other settings", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "agy-title-"));
  try {
    const dir = path.join(home, ".gemini", "antigravity-cli");
    const file = path.join(dir, "settings.json");
    const install = () => execFileSync("node", [at("../../../scripts/set-agy-title.mjs")], { env: { ...process.env, HOME: home } });
    install();
    assert.equal(fs.existsSync(dir), false);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ trustedWorkspaces: ["/w"] }), { mode: 0o600 });
    install();
    const written = JSON.parse(fs.readFileSync(file, "utf8"));
    assert.deepEqual(written.trustedWorkspaces, ["/w"]);
    assert.match(written.title.command, /agy-title\.mjs/);
    assert.equal(fs.statSync(file).mode & 0o777, 0o600);
    fs.writeFileSync(file, JSON.stringify({ title: { command: "mine" } }));
    install();
    assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")), { title: { command: "mine" } });
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

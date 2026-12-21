#!/usr/bin/env node
// Points Antigravity's window title at extras/agent-hooks/agy-title.mjs.
// Antigravity writes this settings file itself, so it can't be a link. A title
// block that is already there is left alone.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const file = path.join(os.homedir(), ".gemini", "antigravity-cli", "settings.json");
const command = 'node "$HOME/.local/share/jenkins-mission-control/extras/agent-hooks/agy-title.mjs"';

if (fs.existsSync(path.dirname(file))) {
  const exists = fs.existsSync(file);
  const settings = exists ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
  if (settings.title === undefined) {
    settings.title = { type: "command", command };
    const temporary = `${file}.mc-tmp`;
    const mode = exists ? fs.statSync(file).mode & 0o777 : 0o600;
    fs.writeFileSync(temporary, JSON.stringify(settings, null, 2) + "\n", { mode });
    fs.renameSync(temporary, file);
    console.log(`set the window title command in ${file}`);
  }
}

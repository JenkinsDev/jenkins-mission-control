// Starts the kanban server if it isn't answering: true when /health answers
// as mc-kanban, false when it still doesn't after starting. Copied verbatim
// into hd-bar/start.js (mods can't import each other).

import { hc, home } from "herdr";

const BASE = "http://127.0.0.1:4317";

async function healthy() {
  try {
    const res = await fetch(`${BASE}/health`);
    if (!res.ok) return false;
    const data = await res.json();
    return data?.name === "mc-kanban";
  } catch {
    return false;
  }
}

const wait = (cx, ms) => new Promise((resolve) => cx.timer.after(ms, () => resolve()));

export async function ensureServer(cx) {
  if (await healthy()) return true;
  const h = home();
  try {
    await hc(["run", "--bg", "--no-parent", "--name", "mc-kanban", "--cwd", h,
      "--", "node", h + "/.local/share/jenkins-mission-control/extras/kanban/server.mjs"]);
  } catch {}
  for (let i = 0; i < 10; i++) {
    if (i > 0) await wait(cx, 300);
    if (await healthy()) return true;
  }
  return false;
}

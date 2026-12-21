// Usage meters as bars, for the Inbox and Workspace sidebars. Reads ~/.local/state/herdr/usage.json
// on the selected machine and runs the collector there where it exists.

import { View, div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { exec, home, readTextFile, theme, checking } from "herdr";
import { selectedMachine } from "./machine.js";

const REFRESH_MS = 5 * 60 * 1000;
const AGE_MS = 30 * 1000;
// install.sh links the clone here on every machine, wherever it lives.
const COLLECTOR = ".local/share/jenkins-mission-control/extras/herdr-usage/collect.mjs";
const USAGE_FILE = ".local/state/herdr/usage.json";
const README = "extras/herdr-usage/README.md";

const TOOL_ORDER = ["claude", "codex", "antigravity", "opencode-go"];
const TOOL_LABEL = { claude: "Claude", codex: "Codex", antigravity: "Antigravity", "opencode-go": "OpenCode Go" };
const DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function toolLabel(tool) {
  const key = String(tool ?? "").toLowerCase();
  return TOOL_LABEL[key] ?? (tool ? String(tool) : "Unknown");
}
function toolRank(tool) {
  const i = TOOL_ORDER.indexOf(String(tool ?? "").toLowerCase());
  return i < 0 ? TOOL_ORDER.length : i;
}
function machineLabel(machine) {
  return machine === null || machine === undefined ? "This computer" : String(machine);
}
function machineShort(machine) {
  return machine === null || machine === undefined ? "this" : String(machine);
}
function cmpMachine(a, b) {
  if (a === b) return 0;
  if (a === null) return -1;
  if (b === null) return 1;
  return String(a).localeCompare(String(b));
}
function accountLabel(meter) {
  if (meter.account !== null && meter.account !== undefined && String(meter.account).trim() !== "") return String(meter.account);
  return "Account unknown, shown per machine";
}
function accountShort(meter) {
  if (meter.account !== null && meter.account !== undefined && String(meter.account).trim() !== "") return String(meter.account).split(" · ")[0];
  return machineShort(meter.machines?.[0] ?? null);
}
// Healthy meters are the theme's cyan, getting low is its yellow, nearly gone is
// the needs-you red. Plain ANSI colours, so status colours keep their meaning.
function toneColor(t, left) {
  return left <= 10 ? t.blocked : left <= 30 ? (t.ansi3 ?? t.working) : (t.ansi6 ?? t.accent);
}
function pad2(n) {
  return String(n).padStart(2, "0");
}
function ageText(at) {
  if (typeof at !== "number" || !Number.isFinite(at)) return "";
  const s = Math.max(0, (Date.now() - at) / 1000);
  if (s < 60) return "now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}
function resetParts(ts) {
  if (typeof ts !== "number" || !Number.isFinite(ts)) return "";
  const delta = ts - Date.now();
  if (delta <= 0) return "now";
  if (delta < 24 * 3600 * 1000) {
    const mins = Math.max(1, Math.ceil(delta / 60000));
    const h = Math.floor(mins / 60), m = mins % 60;
    return h ? `${h}h ${pad2(m)}m` : `${m}m`;
  }
  const d = new Date(ts);
  if (delta < 7 * 24 * 3600 * 1000) return DAY[d.getDay()];
  return `${MONTH[d.getMonth()]} ${d.getDate()}`;
}
// A limit's name split for a bar's two short lines: "Gemini Models weekly" -> Week / Gemini.
function barLabel(name) {
  const text = String(name ?? "");
  const m = text.match(/\b(5[- ]?hours?|5h|weekly|week|monthly|month|daily|day)\b/i);
  const WINDOW = { "5": "5 hours", w: "Week", m: "Month", d: "Day" };
  if (!m) return { window: text, family: "" };
  const window = WINDOW[m[1][0].toLowerCase()] ?? m[1];
  const family = text.replace(m[0], "").replace(/\bmodels?\b/i, "").replace(/\s+/g, " ").trim().replace(/ and /, " + ");
  return { window, family };
}
function joinPath(dir, rel) {
  return `${String(dir).replace(/[\\/]+$/, "")}/${rel}`;
}

export default class Usage extends View {
  init(_props, cx) {
    this.readings = [];
    this.homes = {};
    // Undefined until the first render, which starts the first read: a read
    // started from init stalls at its first file read when the view opens.
    this.machine = undefined;
    this.gen = 0;
    if (checking()) return;
    cx.timer.every(REFRESH_MS, (cx) => this.reload(cx));
    cx.timer.every(AGE_MS, (cx) => cx.notify());
  }

  // Starts a fresh read for the current choice. Results for an older
  // generation are dropped, and a new choice never waits for an old read.
  reload(cx) {
    const gen = this.gen;
    cx.spawn(async (cx) => {
      await this.refresh(gen, cx);
      if (gen !== this.gen) return;
      cx.notify();
    });
  }

  syncMachine(cx) {
    const machine = selectedMachine();
    if (machine === this.machine) return machine;
    this.machine = machine;
    this.gen++;
    this.readings = [];
    if (!checking()) this.reload(cx);
    return machine;
  }

  async machineHome(on) {
    if (on === null || on === undefined) return String(home()).replace(/\\/g, "/").replace(/\/+$/, "");
    if (this.homes[on]) return this.homes[on];
    let r = null;
    try { r = await exec("sh", ["-c", 'printf %s "$HOME"'], { on }); } catch {}
    if (!r || r.code !== 0 || !r.stdout.trim()) {
      try { r = await exec("powershell.exe", ["-NoProfile", "-Command", "[Console]::Write($HOME)"], { on }); } catch {}
    }
    if (!r || r.code !== 0 || !r.stdout.trim()) throw new Error("Cannot find the home folder");
    const dir = r.stdout.trim().replace(/\\/g, "/").replace(/\/+$/, "");
    this.homes[on] = dir;
    return dir;
  }

  accountsFrom(doc, machine) {
    if (!doc || !Array.isArray(doc.accounts)) return [];
    const docAt = typeof doc.at === "number" && Number.isFinite(doc.at) ? doc.at : null;
    return doc.accounts.filter((a) => a && typeof a === "object").map((a) => ({
      machine,
      tool: typeof a.tool === "string" && a.tool ? a.tool : "unknown",
      account: typeof a.account === "string" && a.account.trim() ? a.account.trim() : null,
      plan: typeof a.plan === "string" && a.plan.trim() ? a.plan.trim() : null,
      state: typeof a.state === "string" ? a.state : "error",
      error: typeof a.error === "string" && a.error ? a.error : null,
      at: typeof a.at === "number" && Number.isFinite(a.at) ? a.at : docAt,
      limits: Array.isArray(a.limits) ? a.limits.filter((l) => l && typeof l === "object").map((l) => ({
        name: typeof l.name === "string" && l.name ? l.name : "Limit",
        left: Math.max(0, Math.min(100, typeof l.left === "number" && Number.isFinite(l.left) ? l.left : 0)),
        resets_at: typeof l.resets_at === "number" && Number.isFinite(l.resets_at) ? l.resets_at : null,
      })) : [],
    }));
  }

  async readMachine(machine, cx, gen) {
    let dir;
    try { dir = await this.machineHome(machine); } catch { return []; }
    const collector = joinPath(dir, COLLECTOR);
    const usage = joinPath(dir, USAGE_FILE);
    let doc = null;
    // The saved reading first, so the meters show at once; then a fresh one.
    const saved = await readTextFile(usage, { on: machine }).catch(() => null);
    if (saved) {
      try { this.show(this.accountsFrom(JSON.parse(saved), machine), gen, cx); } catch {}
    }
    const hasCollector = await readTextFile(collector, { on: machine }).then((text) => text !== null).catch(() => false);
    if (hasCollector) {
      try {
        const r = await exec("node", [collector], { on: machine, timeout: 60000 });
        if (r.code === 0) {
          try { doc = JSON.parse(r.stdout); } catch {}
        }
      } catch {}
    }
    if (!doc) {
      const text = await readTextFile(usage, { on: machine }).catch(() => null);
      if (text) {
        try { doc = JSON.parse(text); } catch {}
      }
    }
    return this.accountsFrom(doc, machine);
  }

  // Replaces the readings and redraws.
  show(readings, gen, cx) {
    if (gen !== this.gen) return;
    this.readings = readings;
    cx.notify();
  }

  async refresh(gen, cx) {
    const machine = this.machine;
    let readings = [];
    try { readings = await this.readMachine(machine, cx, gen); } catch {}
    if (gen !== this.gen) return;
    this.readings = readings;
  }

  meters() {
    const groups = new Map();
    for (const reading of this.readings) {
      if (reading.state === "not-installed") continue;
      const who = reading.account !== null ? `account:${reading.account}` : `machine:${reading.machine ?? ""}`;
      const key = `${reading.tool}\u0000${who}`;
      let meter = groups.get(key);
      if (!meter) {
        meter = { key, tool: reading.tool, account: reading.account, machines: [], readings: [] };
        groups.set(key, meter);
      }
      meter.readings.push(reading);
      if (!meter.machines.includes(reading.machine)) meter.machines.push(reading.machine);
    }
    const out = [];
    for (const meter of groups.values()) {
      const readings = [...meter.readings].sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
      const newest = readings[0];
      const plan = newest.plan ?? readings.find((x) => x.plan)?.plan ?? null;
      out.push({
        key: meter.key,
        tool: meter.tool,
        account: meter.account,
        plan,
        machines: [...meter.machines].sort(cmpMachine),
        at: newest.at,
        state: newest.state,
        error: newest.error,
        limits: newest.limits,
      });
    }
    out.sort((a, b) => (toolRank(a.tool) - toolRank(b.tool))
      || toolLabel(a.tool).localeCompare(toolLabel(b.tool))
      || (a.account ?? "").localeCompare(b.account ?? "")
      || String(a.machines[0] ?? "").localeCompare(String(b.machines[0] ?? "")));
    return out;
  }

  stateMessage(t, meter) {
    const tool = String(meter.tool ?? "").toLowerCase();
    if (meter.state === "no-limits") {
      return div().text_size(11).text_color(t.dim).child("No limits").tooltip("No subscription limits");
    }
    if (meter.state === "no-access") {
      if (tool === "opencode-go") {
        return v_flex().gap(0).items_center()
          .child(div().text_size(11).text_color(t.foreground).child("Add a key"))
          .child(div().max_w(140).truncate().text_size(11).text_color(t.dim).child(README).tooltip(`Add a key in ${README}`));
      }
      return div().text_size(11).text_color(t.dim).child("No access");
    }
    if (meter.state === "error") {
      const text = meter.error ? `Couldn't read: ${meter.error}` : "Couldn't read";
      return div().min_w(0).truncate().text_size(11).text_color(t.dim).child(text).tooltip(text);
    }
    return null;
  }

  // One plan in the sidebar: name, account and age, then one vertical bar per limit,
  // left to right, filled from the bottom by what's left.
  barsMeter(t, meter, active, index) {
    const on = meter.machines.includes(active);
    const age = ageText(meter.at);
    const stale = meter.state === "error";
    const hasBars = meter.limits.length > 0 && (meter.state === "ok" || meter.state === "error");
    const msg = this.stateMessage(t, meter);
    const who = [meter.account ? accountShort(meter) : machineLabel(meter.machines?.[0] ?? null), meter.plan].filter(Boolean).join(" · ");

    // One row per limit: what it is and when it resets, then a bar filling left to right.
    const bars = hasBars ? v_flex().w_full().gap(10).when(stale, (el) => el.opacity(0.5))
      .children(meter.limits.map((limit) => {
        const pct = Math.round(limit.left);
        const reset = resetParts(limit.resets_at);
        const { window, family } = barLabel(limit.name);
        const tone = toneColor(t, limit.left);
        return v_flex().w_full().gap(4)
          .child(h_flex().w_full().items_center().gap(8).text_size(12)
            .child(div().min_w(0).truncate().text_color(t.muted).child(family ? `${family} · ${window}` : window))
            .child(div().flex_1())
            .child(div().flex_none().font_semibold().text_color(limit.left > 30 ? t.foreground : tone).child(`${pct}% left`)))
          .child(div().w_full().h(6).rounded(3).bg(t.border).overflow_hidden()
            .child(div().h_full().rounded(3).w(`${pct}%`).bg(tone)))
          .when(Boolean(reset), (el) => el.child(div().text_size(11).text_color(t.dim)
            .child(/\d/.test(reset) && !/^[A-Z]/.test(reset) ? `Resets in ${reset}` : `Resets ${reset}`)))
          .tooltip(`${limit.name}: ${pct}% left${reset ? `, resets ${reset}` : ""}`);
      })) : null;

    return v_flex().id(`usage-bars-meter-${index}`).w_full().gap(8).pt(12).when(index > 0, (el) => el.border_t(1).border_color(t.border))
      .when(!on, (el) => el.opacity(0.4))
      .child(v_flex().gap(2)
        .child(h_flex().justify_between().items_center().gap(8)
          .child(div().text_size(13).font_semibold().text_color(t.foreground).child(toolLabel(meter.tool)))
          .when(Boolean(age), (el) => el.child(div().flex_none().text_size(11).text_color(t.dim).child(age === "now" ? "updated now" : `updated ${age}`))))
        .when(Boolean(who), (el) => el.child(div().truncate().text_size(11).text_color(t.dim).child(who).tooltip(accountLabel(meter)))))
      .when(hasBars, (el) => el.child(bars))
      .when(Boolean(msg), (el) => el.child(msg));
  }

  renderBars(t, meters) {
    const active = selectedMachine();
    const order = [...meters].sort((a, b) => Number(b.machines.includes(active)) - Number(a.machines.includes(active)));
    return v_flex().id("usage-bars").size_full()
      // Only a space on another machine needs saying which machine these are for.
      .when(active !== null, (el) => el.child(div().flex_none().px(12).pt(12).text_size(12).text_color(t.dim).child(`On ${active}`)))
      .child(v_flex().id("usage-vscroll").flex_1().min_h(0).px(12).pb(12).gap(12).overflow_y_scrollbar()
        .children(order.map((meter, i) => this.barsMeter(t, meter, active, i))));
  }

  render(cx) {
    const t = theme();
    this.syncMachine(cx);
    const meters = this.meters();
    if (!meters.length) return div().id("usage-empty").size_full();
    return this.renderBars(t, meters);
  }
}

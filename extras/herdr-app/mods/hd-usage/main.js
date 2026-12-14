// Usage meters for the Inbox (a horizontal row of account cards) and the
// Workspace (vertical bars in the sidebar). Reads ~/.local/state/herdr/usage.json
// on this machine and each connected machine, running the collector where it
// exists there. Accounts are merged by tool and account, newest reading wins.

import { View, div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { exec, hc, home, readTextFile, theme, props, spaces, checking } from "herdr";

const REFRESH_MS = 5 * 60 * 1000;
const AGE_MS = 30 * 1000;
// install.sh links the clone here on every machine, wherever it lives.
const COLLECTOR = ".local/share/jenkins-mission-control/extras/herdr-usage/collect.mjs";
const USAGE_FILE = ".local/state/herdr/usage.json";
const README = "extras/herdr-usage/README.md";

const TOOL_ORDER = ["claude", "codex", "antigravity", "opencode-go"];
const TOOL_LABEL = { claude: "Claude", codex: "Codex", antigravity: "Antigravity", "opencode-go": "OpenCode Go" };
const SHORT_LIMIT = {
  "5-hour": "5h", "5 hour": "5h", "5h": "5h",
  weekly: "wk", week: "wk", monthly: "mo", month: "mo", daily: "day", day: "day",
};
const DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function toolLabel(tool) {
  const key = String(tool ?? "").toLowerCase();
  return TOOL_LABEL[key] ?? (tool ? String(tool) : "Unknown");
}
function toolShort(tool) {
  const key = String(tool ?? "").toLowerCase();
  return key === "opencode-go" ? "OC Go" : toolLabel(tool);
}
function toolRank(tool) {
  const i = TOOL_ORDER.indexOf(String(tool ?? "").toLowerCase());
  return i < 0 ? TOOL_ORDER.length : i;
}
function shortLimit(name) {
  const key = String(name ?? "").toLowerCase();
  return SHORT_LIMIT[key] ?? String(name ?? "");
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
function resetText(ts) {
  const part = resetParts(ts);
  return part ? `resets ${part}` : "";
}
function joinPath(dir, rel) {
  return `${String(dir).replace(/[\\/]+$/, "")}/${rel}`;
}

export default class Usage extends View {
  init(_props, cx) {
    this.by = localStorage.getItem("usage.by") === "machine" ? "machine" : "account";
    this.readings = [];
    this.remotes = [];
    this.homes = {};
    if (checking()) return;
    cx.spawn(async (cx) => {
      await this.refresh(cx);
      cx.notify();
    });
    cx.timer.every(REFRESH_MS, (cx) => {
      cx.spawn(async (cx) => {
        await this.refresh(cx);
        cx.notify();
      });
    });
    cx.timer.every(AGE_MS, (cx) => cx.notify());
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

  async readMachine(machine, cx) {
    let dir;
    try { dir = await this.machineHome(machine); } catch { return []; }
    const collector = joinPath(dir, COLLECTOR);
    const usage = joinPath(dir, USAGE_FILE);
    let doc = null;
    // The saved reading first, so the meters show at once; then a fresh one.
    const saved = await readTextFile(usage, { on: machine }).catch(() => null);
    if (saved) {
      try { this.show(this.accountsFrom(JSON.parse(saved), machine), machine, cx); } catch {}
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

  // Replaces one machine's readings and redraws.
  show(readings, machine, cx) {
    this.readings = [...this.readings.filter((r) => r.machine !== machine), ...readings];
    cx.notify();
  }

  async refresh(cx) {
    const r = await hc(["machine", "ls", "--json"]).catch(() => null);
    if (r && r.code === 0) {
      try {
        const list = JSON.parse(r.stdout).machines ?? [];
        this.remotes = list.filter((m) => m && m.name && m.state === "connected" && !m.temporary).map((m) => m.name);
      } catch {}
    }
    const machines = [null, ...this.remotes];
    const groups = await Promise.all(machines.map(async (machine) => {
      try { return await this.readMachine(machine, cx); } catch { return []; }
    }));
    this.readings = groups.flat();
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

  setBy(value, cx) {
    this.by = value === "machine" ? "machine" : "account";
    localStorage.setItem("usage.by", this.by);
    cx.notify();
  }

  stateMessage(t, meter, compact) {
    const tool = String(meter.tool ?? "").toLowerCase();
    if (meter.state === "no-limits") {
      return div().text_size(compact ? 11 : 12).text_color(t.dim).child(compact ? "No limits" : "No subscription limits").tooltip("No subscription limits");
    }
    if (meter.state === "no-access") {
      if (tool === "opencode-go") {
        return compact
          ? v_flex().gap(0).items_center()
            .child(div().text_size(11).text_color(t.foreground).child("Add a key"))
            .child(div().max_w(140).truncate().text_size(11).text_color(t.dim).child(README).tooltip(`Add a key in ${README}`))
          : v_flex().gap(2)
            .child(div().text_size(12).text_color(t.foreground).child("Add a key"))
            .child(div().text_size(11).text_color(t.dim).child(`See ${README}`));
      }
      return div().text_size(compact ? 11 : 12).text_color(t.dim).child("No access");
    }
    if (meter.state === "error") {
      const text = meter.error ? `Couldn't read: ${meter.error}` : "Couldn't read";
      return div().min_w(0).truncate().text_size(compact ? 11 : 12).text_color(t.dim).child(text).tooltip(text);
    }
    return null;
  }

  meterCard(t, meter, index) {
    const age = ageText(meter.at);
    const stale = meter.state === "error";
    const hasBars = meter.limits.length > 0 && (meter.state === "ok" || meter.state === "error");
    const msg = this.stateMessage(t, meter, false);

    const header = h_flex().justify_between().items_center().gap(8)
      .child(div().min_w(0).truncate().text_size(13).font_semibold().text_color(t.foreground).child(toolLabel(meter.tool)))
      .when(Boolean(age), (el) => el.child(div().flex_none().text_size(11).text_color(t.dim).child(`read ${age}`)));

    const acct = h_flex().gap(6).min_w(0).mt(2)
      .child(div().min_w(0).truncate().text_size(11).text_color(meter.account ? t.muted : t.dim)
        .when(!meter.account, (el) => el.italic())
        .child(accountLabel(meter)))
      .when(Boolean(meter.plan), (el) => el.child(div().flex_none().text_size(11).text_color(t.dim).child(`· ${meter.plan}`)));

    const tags = h_flex().gap(4).mt(5).flex_wrap()
      .children(meter.machines.map((machine) => h_flex().h(18).px(4).items_center().rounded(4).border(1).border_color(t.border)
        .text_size(11).text_color(t.dim).child(machineLabel(machine))));

    const bars = hasBars ? v_flex().w_full().gap(8).when(stale, (el) => el.opacity(0.5))
      .children(meter.limits.map((limit) => {
        const pct = Math.round(limit.left);
        const reset = resetText(limit.resets_at);
        return v_flex().gap(3)
          .child(h_flex().justify_between().items_center().gap(8).text_size(11).text_color(t.muted)
            .child(div().flex_none().child(limit.name))
            .child(h_flex().flex_1().min_w(0).justify_end()
              .child(div().min_w(0).truncate().child(`${pct}% left${reset ? ` · ${reset}` : ""}`))))
          .child(div().w_full().h(4).rounded(2).bg(t.border).overflow_hidden()
            .child(div().h_full().rounded(2).w(`${pct}%`).bg(toneColor(t, limit.left))));
      })) : null;

    // Every limit is listed. The frame, its padding and the name line stay put;
    // only the body scrolls when the card is taller than the band.
    return v_flex().id(`usage-meter-${index}`).flex_1().min_w(220).min_h(0).py(12).gap(2).rounded(8).overflow_hidden().bg(t.background).border(1).border_color(t.border)
      .child(div().flex_none().px(12).child(header))
      .child(v_flex().id(`usage-meter-body-${index}`).flex_1().min_h(0).px(12).overflow_y_scrollbar()
      .child(acct)
      .when(meter.machines.length > 0, (el) => el.child(tags))
      .when(hasBars, (el) => el.child(v_flex().w_full().mt(8).gap(6)
        .when(Boolean(msg), (m) => m.child(msg))
        .child(bars)))
      .when(!hasBars && Boolean(msg), (el) => el.child(v_flex().w_full().mt(8).child(msg))));
  }

  machineRow(t, meter, ci, ri) {
    const age = ageText(meter.at);
    const stale = meter.state === "error";
    const hasBars = meter.limits.length > 0 && (meter.state === "ok" || meter.state === "error");
    const msg = this.stateMessage(t, meter, true);
    const meta = [meter.plan, age ? `read ${age}` : ""].filter(Boolean).join(" · ");

    const left = v_flex().w(116).flex_none().min_w(0).gap(2)
      .child(div().min_w(0).truncate().text_size(12).text_color(t.foreground).child(toolLabel(meter.tool)))
      .child(div().min_w(0).truncate().text_size(11).text_color(meter.account ? t.muted : t.dim)
        .child(meter.account ? accountLabel(meter) : "account unknown").tooltip(accountLabel(meter)))
      .when(Boolean(meta), (el) => el.child(div().min_w(0).truncate().text_size(11).text_color(t.dim).child(meta)));

    const bars = hasBars ? h_flex().w_full().gap(8).items_start().when(stale, (el) => el.opacity(0.5))
      .children(meter.limits.map((limit) => {
        const pct = Math.round(limit.left);
        const rs = resetParts(limit.resets_at);
        return v_flex().flex_1().min_w(0).gap(2)
          .child(div().min_w(0).truncate().text_size(11).text_color(t.muted).child(`${shortLimit(limit.name)} ${pct}%`)
            .tooltip(`${limit.name}: ${pct}% left${rs ? `, resets ${rs}` : ""}`))
          .child(div().w_full().h(4).rounded(2).bg(t.border).overflow_hidden()
            .child(div().h_full().rounded(2).w(`${pct}%`).bg(toneColor(t, limit.left))))
          .when(Boolean(rs), (el) => el.child(div().min_w(0).truncate().text_size(11).text_color(t.dim).child(rs)));
      })) : null;

    const right = v_flex().flex_1().min_w(0).gap(4)
      .when(hasBars, (el) => el.child(bars))
      .when(Boolean(msg), (el) => el.child(msg));

    return h_flex().id(`usage-machine-${ci}-${ri}`).gap(10).items_start().mt(8).child(left).child(right);
  }

  machineCard(t, machine, meters, index) {
    return v_flex().id(`usage-machine-${index}`).flex_1().min_w(320).min_h(0).py(12).gap(4).rounded(8).overflow_hidden().bg(t.background).border(1).border_color(t.border)
      .child(h_flex().flex_none().px(12).justify_between().items_center().gap(8)
        .child(div().min_w(0).truncate().text_size(13).font_semibold().text_color(t.foreground).child(machineLabel(machine)))
        .child(div().flex_none().text_size(11).text_color(t.dim).child(`${meters.length} account${meters.length === 1 ? "" : "s"}`)))
      .child(v_flex().id(`usage-machine-body-${index}`).flex_1().min_h(0).px(12).overflow_y_scrollbar()
        .children(meters.map((meter, i) => this.machineRow(t, meter, index, i))));
  }

  machineGroups(meters) {
    const machines = [];
    for (const meter of meters) {
      for (const machine of meter.machines) {
        if (!machines.includes(machine)) machines.push(machine);
      }
    }
    machines.sort(cmpMachine);
    return machines.map((machine) => ({ machine, meters: meters.filter((m) => m.machines.includes(machine)) }));
  }

  renderRow(t, meters) {
    const by = this.by === "machine" ? "machine" : "account";
    const seg = h_flex().p(2).gap(2).rounded(6).bg(t.raised).border(1).border_color(t.border).children(
      [["account", "By account"], ["machine", "By machine"]].map(([value, label]) => {
        const on = by === value;
        return h_flex().id(`usage-by-${value}`).h(24).px(12).items_center().rounded(4).cursor_pointer()
          .text_size(12).text_color(on ? t.foreground : t.muted)
          .when(on, (el) => el.bg(t.hover))
          .when(!on, (el) => el.hover((s) => s.text_color(t.foreground)))
          .on_click((_e, cx) => this.setBy(value, cx))
          .child(label);
      }));
    const cards = by === "account"
      ? meters.map((meter, i) => this.meterCard(t, meter, i))
      : this.machineGroups(meters).map((group, i) => this.machineCard(t, group.machine, group.meters, i));
    // A band of its own above the inbox: surface colour and a line under it, its
    // content on the inbox's 1040px column, the cards sharing the width.
    return v_flex().id("usage-row").size_full().items_center().px(24).bg(t.surface).border_b(1).border_color(t.border)
      .child(v_flex().w_full().max_w(1040).h_full().pt(16).pb(16).gap(12)
        .child(h_flex().flex_none().justify_end().child(seg))
        .child(h_flex().id("usage-cards").w_full().flex_1().min_h(0).gap(12).items_stretch().overflow_x_scrollbar().children(cards)));
  }

  // One plan in the sidebar: name, account and age, then one vertical bar per limit,
  // left to right, filled from the bottom by what's left.
  barsMeter(t, meter, active, index) {
    const on = meter.machines.includes(active);
    const age = ageText(meter.at);
    const stale = meter.state === "error";
    const hasBars = meter.limits.length > 0 && (meter.state === "ok" || meter.state === "error");
    const msg = this.stateMessage(t, meter, true);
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
    const active = spaces().find((s) => s.active)?.machine ?? null;
    const order = [...meters].sort((a, b) => Number(b.machines.includes(active)) - Number(a.machines.includes(active)));
    return v_flex().id("usage-bars").size_full()
      // Only a space on another machine needs saying which machine these are for.
      .when(active !== null, (el) => el.child(div().flex_none().px(12).pt(12).text_size(12).text_color(t.dim).child(`On ${active}`)))
      .child(v_flex().id("usage-vscroll").flex_1().min_h(0).px(12).pb(12).gap(12).overflow_y_scrollbar()
        .children(order.map((meter, i) => this.barsMeter(t, meter, active, i))));
  }

  render() {
    const t = theme();
    const look = props()?.look === "bars" ? "bars" : "row";
    const meters = this.meters();
    if (!meters.length) return div().id("usage-empty").size_full();
    return look === "bars" ? this.renderBars(t, meters) : this.renderRow(t, meters);
  }
}

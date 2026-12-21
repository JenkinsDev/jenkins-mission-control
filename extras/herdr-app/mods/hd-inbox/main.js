// The Inbox: lead agents as state cards in four lanes side by side, by what they
// need from you. A lane header shows its count and folds the lane to a strip.
// One card design: status mark, name, space › tab · tool · age, what it's
// doing, controls under it, and its sub-agents. Sub-agents are terminals
// started with `hc run` (they record a parent); they open in a peek.

import { View, div, svg, image, PathBuilder, Background } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { openPeek } from "./open.js";
import { agents, terminals, spaces, panes, run, theme, setAgentOrder, openOverlay, checking } from "herdr";
import { getChanges, listPending } from "./api.js";
import { decisionsLine, groupCallouts, hasOpenDecision } from "./callouts.js";
import { calloutBlock, closedAgentsCard } from "./callouts-view.js";
import { localAddress, machineOfAddress, machineOnline, selectedMachine } from "./machine.js";

const RANK = { blocked: 3, done: 2, working: 1, idle: 0 };
const SECTIONS = [
  ["blocked", "Needs you"],
  ["done", "Finished"],
  ["working", "Working"],
  ["idle", "Idle"],
];
const SUBS_SHOWN = 3;
const wait = (cx, ms) => new Promise((resolve) => cx.timer.after(ms, () => resolve()));

// Sub-agents report done when they hand back to their lead: that's idle here, as in Herdr's list.
const subStatus = (k) => (k.status === "error" ? "blocked" : k.status === "done" ? "idle" : k.status ?? "idle");
const top = (a, b) => ((RANK[b] ?? -1) > (RANK[a] ?? -1) ? b : a);

function ago(ms) {
  if (!ms) return "";
  const s = Math.max(0, (Date.now() - ms) / 1000);
  if (s < 60) return "now";
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86400)}d`;
}

// The harness and, for hc templates, which one: "Claude Code", "OpenCode · deepseek-flash".
function toolLabel(program, template) {
  const name = program?.name ?? "";
  return template ? (name && name !== template ? `${name} · ${template}` : template) : name;
}

// Terminal titles carry harness decoration: Claude's spinner glyph, OpenCode's "OC | ".
const clean = (title) => (title ?? "").replace(/^[^\p{L}\p{N}]+/u, "").replace(/^OC \| /, "").trim();

// A card's name: the pane's or tab's given name, else the session title the agent set.
function cardName(a, tab) {
  return a.pane_name || (tab?.named ? a.tab_name : "") || clean(a.title) || a.program?.name || a.tab_name;
}

// Our peek (hd-peek), with Next waiting. Herdr doesn't let one mod import another's
// files, so open.js is a copy of hd-peek/open.js: keep them the same.
const peek = (terminal) => openPeek(terminal);

export default class Inbox extends View {
  init(_props, cx) {
    this.folded = {};
    for (const [key] of SECTIONS) {
      const saved = localStorage.getItem(`fold.${key}`);
      this.folded[key] = saved === null
        ? (key === "idle" && localStorage.getItem("idle.open") !== "1")
        : saved === "1";
    }
    this.expanded = new Set(); // cards showing all their sub-agents
    this.confirming = null; // tab id whose close is being confirmed
    this.hovered = null;
    this.widths = {};
    for (const [key] of SECTIONS) {
      const saved = localStorage.getItem(`width.${key}`);
      const n = saved === null ? NaN : Number(saved);
      if (Number.isFinite(n)) this.widths[key] = n;
    }
    this.resize = null; // lane width drag in progress
    this.resizeHover = null;
    this.callouts = [];
    this.calloutsRev = 0;
    this.calloutsMachine = selectedMachine();
    this.calloutsGen = 0;
    if (checking()) return;
    cx.timer.every(30000, (cx) => cx.notify()); // ages
    this.startCallouts(cx);
  }

  // Load callouts from the selected machine's kanban server. A machine switch
  // bumps the generation so results from the old machine are dropped, and a
  // new load starts without waiting for the old machine's long poll.
  startCallouts(cx) {
    if (checking()) return;
    const gen = ++this.calloutsGen;
    cx.spawn(async (cx) => {
      while (gen === this.calloutsGen) {
        try {
          const data = await listPending();
          if (gen !== this.calloutsGen) return;
          this.callouts = data.callouts ?? [];
          if (typeof data.rev === "number") this.calloutsRev = data.rev;
          cx.notify();
          for (;;) {
            const { rev } = await getChanges(this.calloutsRev);
            if (gen !== this.calloutsGen) return;
            if (rev !== this.calloutsRev) break;
          }
        } catch {
          if (gen !== this.calloutsGen) return;
          this.callouts = [];
          cx.notify();
          await wait(cx, 5000);
        }
      }
    });
  }

  syncMachine(cx) {
    const machine = selectedMachine();
    if (machine === this.calloutsMachine) return machine;
    this.calloutsMachine = machine;
    this.callouts = [];
    this.calloutsRev = 0;
    this.startCallouts(cx);
    return machine;
  }

  toggle(key, cx) {
    this.folded[key] = !this.folded[key];
    localStorage.setItem(`fold.${key}`, this.folded[key] ? "1" : "0");
    cx.notify();
  }

  clearWidth(key, cx) {
    delete this.widths[key];
    localStorage.removeItem(`width.${key}`);
    if (this.resize?.key === key) this.resize = null;
    cx.notify();
  }

  windowMove(e, cx) {
    const r = this.resize;
    if (!r) return;
    if (e.pressed_button !== "left") {
      this.resize = null;
      cx.notify();
      return;
    }
    if (!r.active) {
      const dx = e.position.x - r.x;
      if (dx * dx < 16) return;
      r.active = true;
    }
    r.width = Math.max(280, Math.min(900, Math.round(r.start + (e.position.x - r.x))));
    cx.notify();
  }

  windowUp(_e, cx) {
    const r = this.resize;
    this.resize = null;
    if (!r) return;
    if (r.active) {
      this.widths[r.key] = r.width;
      localStorage.setItem(`width.${r.key}`, String(r.width));
    }
    cx.notify();
  }

  // Lead agents with their live sub-agent trees, newest-first within a state.
  model() {
    const all = terminals();
    const byAddr = new Map(all.map((k) => [k.address, k]));
    const listed = agents();
    const kids = new Map();
    for (const k of all) {
      if (!k.parent || k.state !== "live") continue;
      if (!kids.has(k.parent)) kids.set(k.parent, []);
      kids.get(k.parent).push(k);
    }
    const tree = (addr, seen = new Set()) => (kids.get(addr) ?? []).flatMap((k) =>
      seen.has(k.address) ? [] : (seen.add(k.address), [k, ...tree(k.address, seen)]));
    const nested = new Set([...kids.values()].flat().map((k) => k.address));
    const spaceOf = new Map(spaces().map((s) => [s.id, s]));
    const machine = selectedMachine();
    const leads = listed.filter((a) => !nested.has(a.address) && machineOfAddress(a.address) === machine);
    const grouped = groupCallouts(this.callouts ?? [], leads.map((a) => localAddress(a.address)));
    this.closedCallouts = grouped.closed;
    return leads.map((a) => {
      const subs = tree(a.address).map((k) => ({ k, status: listed.find((x) => x.address === k.address)?.status ?? subStatus(k) }));
      const callouts = grouped.byAgent.get(localAddress(a.address)) ?? [];
      let state = subs.reduce((s, x) => top(s, x.status), a.status);
      if (hasOpenDecision(callouts)) state = top(state, "blocked");
      const me = byAddr.get(a.address);
      const space = spaceOf.get(a.space);
      return { a, me, subs, state, space, callouts, name: cardName(a, space?.tabs.find((c) => c.id === a.tab)) };
    }).sort((x, y) => (RANK[y.state] - RANK[x.state]) || ((y.a.since ?? 0) - (x.a.since ?? 0)));
  }

  // What closing this tab ends, in words.
  closeNote(card) {
    const { a, subs, space } = card;
    const tab = space?.tabs.find((c) => c.id === a.tab);
    const others = Math.max(0, (tab?.panes ?? 1) - 1);
    const parts = [];
    if (subs.length) parts.push(`${subs.length} sub-agent${subs.length > 1 ? "s" : ""}`);
    if (others) parts.push(`${others} other pane${others > 1 ? "s" : ""}`);
    let note = `Closes the tab ${a.tab_name}${parts.length ? ` and ends ${parts.join(" and ")}` : ""}.`;
    if (space && space.tabs.length === 1) note += ` It's the last tab in ${space.name}, so the space closes too.`;
    return note;
  }

  open(a) {
    run("layout.switch", { name: "workspace" });
    run("space.select", { id: a.space });
    run("tab.select", { id: a.tab });
    run("pane.focus", { pane: a.pane });
  }

  mark(t, status, size = 16) {
    const slot = h_flex().w(size).h(20).flex_none().items_center().justify_center();
    if (status === "working") return slot.child(div().size(9).flex_none().rounded_full().border(2).border_color(t.working));
    if (status === "blocked") return slot.child(div().size(8).rounded_full().bg(t.blocked));
    if (status === "done") return slot.child(div().size(8).rounded_full().bg(t.done));
    return slot.child(div().size(7).rounded_full().border(1.5).border_color(t.idle ?? t.dim));
  }

  button(t, id, label, onClick, kind = "plain") {
    const primary = kind === "primary", danger = kind === "danger", ghost = kind === "ghost";
    return h_flex().id(id).h(28).px(ghost ? 0 : 12).when(ghost, (el) => el.w(28).justify_center()).flex_none().items_center().rounded(6)
      .text_size(12).cursor_pointer().border(1)
      .border_color(ghost ? "#00000000" : danger ? t.blocked + "80" : primary ? t.accent + "80" : t.border)
      .bg(ghost ? "#00000000" : danger ? t.blocked + "26" : primary ? t.accent + "26" : t.raised)
      .text_color(ghost ? t.dim : t.foreground)
      .hover((s) => s.border_color(t.dim).text_color(t.foreground))
      .on_click((_e, cx) => { cx.stop_propagation(); onClick(cx); })
      .child(label);
  }

  doing(t, card) {
    const { a, me, state } = card;
    const msg = me?.report?.msg;
    if (state === "blocked" && a.status === "blocked") {
      return h_flex().gap(6).min_w(0).child(div().flex_none().text_color(t.foreground).child("Waiting for your answer"))
        .when(Boolean(msg), (el) => el.child(div().min_w(0).truncate().text_color(t.dim).child(`· ${msg}`)));
    }
    const waiting = decisionsLine(card.callouts);
    if (waiting) return div().min_w(0).truncate().text_color(t.foreground).child(waiting);
    const title = clean(a.title);
    const line = msg || (title !== card.name ? title : "");
    if (!line) return null;
    return div().min_w(0).truncate().text_color(state === "idle" ? t.dim : t.muted).child(line);
  }

  subRow(t, k, status) {
    const msg = k.report?.msg || clean(k.title);
    return h_flex().id(`sub-${k.address}`).w_full().min_w(0).px(4).py(4).gap(8).items_start().rounded(6).cursor_pointer().text_size(12)
      .hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => { cx.stop_propagation(); peek(k.address); })
      .child(this.mark(t, status))
      .child(v_flex().flex_1().min_w(0)
        .child(h_flex().min_w(0).gap(6).items_center()
          .child(div().min_w(0).truncate().text_color(t.foreground).child(k.name || k.address))
          .child(div().min_w(0).truncate().text_size(11).text_color(t.dim).child(toolLabel(k.program, k.template))))
        .when(Boolean(msg), (el) => el.child(div().min_w(0).truncate().text_color(t.dim).child(msg))));
  }

  card(t, card) {
    const { a, me, subs, state, space } = card;
    const closable = state === "done" || state === "idle";
    const confirming = this.confirming === a.tab;
    const showX = closable && (this.hovered === a.address || confirming);
    const blockedSub = subs.find((x) => x.status === "blocked");
    const replyTo = a.status === "blocked" ? a.address : blockedSub?.k.address;
    const line = this.doing(t, card);
    const shownSubs = this.expanded.has(a.address) ? subs : subs.slice(0, SUBS_SHOWN);

    const acts = h_flex().mt(10).ml(24).gap(6).items_center()
      .when(state === "blocked" && Boolean(replyTo), (el) => el.child(this.button(t, `reply-${a.address}`, "Reply", () => peek(replyTo), "primary")))
      .when(state === "done" || state === "working", (el) => el.child(this.button(t, `peek-${a.address}`, "Peek", () => peek(a.address))))
      .child(this.button(t, `open-${a.address}`, "Open", () => this.open(a)))
      .child(div().flex_1())
      .when(showX, (el) => el.child(this.button(t, `x-${a.address}`, svg("mods/workspace-chrome/x.svg").size(14), (cx) => { this.confirming = confirming ? null : a.tab; cx.notify(); }, "ghost")));

    const age = ago(a.since);
    // An unnamed tab is only a number, and the card's title already says what it is doing.
    const named = a.tab_name && !/^\d+$/.test(a.tab_name);
    const metaText = [space?.name ?? a.space_name ?? "", ...(named ? ["›", a.tab_name] : []), "·", toolLabel(a.program, me?.template), ...(age ? ["·", age] : [])].join(" ");
    const meta = div().min_w(0).truncate().text_size(12).text_color(t.dim).child(metaText);

    const head = h_flex().gap(8).items_start().min_w(0)
      .child(this.mark(t, state))
      .child(v_flex().flex_1().min_w(0)
        .child(div().h(20).min_w(0).truncate().text_size(13).font_semibold().text_color(state === "idle" ? t.muted : t.foreground).child(card.name))
        .child(meta));

    const confirm = v_flex().mt(8).ml(24).p(12).gap(8).rounded(8).bg(t.raised).border(1).border_color(t.border)
      .child(div().text_size(13).font_semibold().text_color(t.foreground).child(`Close ${a.tab_name}?`))
      .child(div().text_size(12).text_color(t.dim).child(this.closeNote(card)))
      .child(h_flex().gap(8).justify_end()
        .child(this.button(t, `xno-${a.address}`, "Cancel", (cx) => { this.confirming = null; cx.notify(); }))
        .child(this.button(t, `xok-${a.address}`, "Close tab", (cx) => { this.confirming = null; run("tab.close", { id: a.tab, confirmed: true }); cx.notify(); }, "danger")));

    return v_flex().id(`card-${a.address}`).w_full().rounded(8).border(1).border_color(t.border).cursor_pointer()
      .hover((s) => s.bg(t.hover).border_color(t.dim))
      .on_hover((h, cx) => { const was = this.hovered; this.hovered = h ? a.address : was === a.address ? null : was; if (was !== this.hovered) cx.notify(); })
      .on_click(() => this.open(a))
      .child(v_flex().w_full().min_w(0).p(12)
        .child(head)
        .when(Boolean(line), (el) => el.child(h_flex().mt(8).ml(24).min_w(0).text_size(12).child(line)))
        .when(Boolean(card.callouts?.length), (el) => el.child(calloutBlock(t, this, card.callouts, a.address)))
        .child(acts)
        .when(confirming, (el) => el.child(confirm))
        .when(subs.length > 0, (el) => el.child(v_flex().mt(12).pt(8).border_t(1).border_color(t.border)
          .children(shownSubs.map(({ k, status }) => this.subRow(t, k, status)))
          .when(subs.length > SUBS_SHOWN, (el) => el.child(
            h_flex().id(`more-${a.address}`).h(28).px(4).items_center().rounded(6).text_size(12).text_color(t.dim).cursor_pointer()
              .hover((s) => s.text_color(t.foreground))
              .on_click((_e, cx) => { cx.stop_propagation(); this.expanded.has(a.address) ? this.expanded.delete(a.address) : this.expanded.add(a.address); cx.notify(); })
              .child(this.expanded.has(a.address) ? "Show fewer" : `+${subs.length - SUBS_SHOWN} more`))))));
  }

  lane(t, s, closed, width) {
    const colour = { blocked: t.blocked, done: t.done, working: t.working, idle: t.idle ?? t.dim }[s.key] ?? t.dim;
    const count = s.cards.length + (s.closed ? 1 : 0);
    const countColor = s.key === "idle" ? t.muted : colour;
    const folded = Boolean(this.folded[s.key]);
    const rect = PathBuilder.fill().move_to("0%", "0%").line_to("100%", "0%").line_to("100%", "100%").line_to("0%", "100%").close().build();

    if (folded) {
      return v_flex().id(`lane-${s.key}`).w(72).h_full().min_h(0).flex_none().overflow_hidden()
        .border_r(1).border_color(t.border).cursor_pointer()
        .transition("width", { duration: 180, easing: "ease-out" })
        .on_click((_e, cx) => this.toggle(s.key, cx))
        .child(v_flex().id(`lane-head-${s.key}`).w(72).h(64).flex_none().relative().overflow_hidden()
          .border_t(3).border_color(colour)
          .child(globalThis.window.paint_path(rect, Background.linear_gradient(180, colour + "24", colour + "00"))
            .absolute().top(0).left(0).size_full())
          .child(h_flex().size_full().items_center().justify_center()
            .child(div().text_size(20).font_semibold().text_color(countColor).child(String(count)))))
        .child(v_flex().w(72).flex_1().min_h(0).bg(colour + "0a"));
    }

    const header = v_flex().id(`lane-head-${s.key}`).w(width).h(64).flex_none().relative().overflow_hidden()
      .border_t(3).border_color(colour).cursor_pointer()
      .on_click((_e, cx) => this.toggle(s.key, cx))
      .child(globalThis.window.paint_path(rect, Background.linear_gradient(180, colour + "24", colour + "00"))
        .absolute().top(0).left(0).size_full())
      .child(h_flex().h_full().px(16).gap(8).items_center()
        .child(div().text_size(26).font_semibold().line_height("26px").text_color(countColor).child(String(count)))
        .child(div().text_size(12).font_semibold().text_color(t.muted).child(s.title)));

    const dragging = Boolean(this.resize?.active && this.resize.key === s.key);
    const showLine = this.resizeHover === s.key || dragging;
    const handle = div().id(`lane-resize-${s.key}`).absolute().top(0).right(0).w(6).h_full().cursor_col_resize()
      .on_hover((h, cx) => {
        const next = h ? s.key : (this.resizeHover === s.key ? null : this.resizeHover);
        if (next === this.resizeHover) return;
        this.resizeHover = next;
        cx.notify();
      })
      .on_mouse_down("left", (e, cx) => {
        cx.stop_propagation();
        if (e.click_count === 2) {
          this.clearWidth(s.key, cx);
          return;
        }
        this.resize = { key: s.key, x: e.position.x, start: width, width, active: false };
        cx.notify();
      })
      .on_click((_e, cx) => { cx.stop_propagation(); })
      .when(showLine, (el) => el.child(div().absolute().top(0).right(0).w(2).h_full().bg(t.accent)));

    return v_flex().id(`lane-${s.key}`).relative().w(width).h_full().min_h(0).flex_none().overflow_hidden()
      .border_r(1).border_color(t.border)
      .when(!dragging, (el) => el.transition("width", { duration: 180, easing: "ease-out" }))
      .child(header)
      .child(v_flex().id(`lane-body-${s.key}`).w(width).flex_1().min_h(0).gap(8).px(12).pb(16).overflow_y_scrollbar()
        .when(s.closed, (el) => el.child(closedAgentsCard(t, this, closed)))
        .children(s.cards.map((c) => this.card(t, c)))
        .when(!s.closed && !s.cards.length, (el) => el.child(
          div().px(4).py(8).text_size(12).text_color(t.dim).child(s.key === "idle" ? "No idle agents" : "Nothing here"))))
      .child(handle);
  }

  render(cx) {
    const t = theme();
    const machine = this.syncMachine(cx);
    if (machine !== null && !machineOnline(machine)) {
      return v_flex().id("inbox").size_full().min_h(0).bg(t.background).overflow_hidden()
        .child(v_flex().id("inbox-offline").size_full().items_center().justify_center().px(24)
          .child(div().max_w(360).whitespace_normal().text_center().text_size(13).line_height("19px").text_color(t.dim)
            .child(`${machine} is offline. Its agents and callouts come back when it reconnects.`)));
    }
    const cards = this.model();
    setAgentOrder(cards.map((c) => c.a.address));
    const closed = this.closedCallouts ?? [];
    const closedIn = closed.length ? (hasOpenDecision(closed) ? "blocked" : "done") : null;
    const sections = SECTIONS.map(([key, title]) => ({
      key, title, closed: key === closedIn, cards: cards.filter((c) => c.state === key),
    }));
    const foldedCount = sections.filter((s) => this.folded[s.key]).length;
    const openSections = sections.filter((s) => !this.folded[s.key]);
    const savedTotal = openSections.reduce((n, s) => n + (this.widths[s.key] ?? 0), 0);
    const unsaved = openSections.filter((s) => this.widths[s.key] == null).length;
    const sharedWidth = this.size && unsaved > 0
      ? Math.max(360, Math.floor((this.size.width - 72 * foldedCount - savedTotal) / unsaved))
      : 360;
    const laneWidth = (s) => {
      if (this.resize?.active && this.resize.key === s.key) return this.resize.width;
      return this.widths[s.key] ?? sharedWidth;
    };

    const empty = v_flex().pt(48).items_center().gap(8).text_size(13).text_color(t.dim)
      .child(div().text_color(t.muted).child("No agents running"))
      .child(div().child("Start one with New in the top right."));

    return v_flex().id("inbox").size_full().min_h(0).bg(t.background).overflow_hidden()
      .on_window_mouse_move((e, cx) => this.windowMove(e, cx))
      .on_window_mouse_up("left", (e, cx) => this.windowUp(e, cx))
      .when(!cards.length && !closed.length, (el) => el.child(empty))
      .when(Boolean(cards.length || closed.length), (el) => el.child(
        h_flex().id("lanes").w_full().flex_1().min_h(0).items_stretch().overflow_x_scrollbar()
          .on_size_change((size, cx) => {
            if (this.size?.width === size.width && this.size?.height === size.height) return;
            this.size = size;
            cx.notify();
          })
          .children(sections.map((s) => this.lane(t, s, closed, laneWidth(s))))));
  }
}

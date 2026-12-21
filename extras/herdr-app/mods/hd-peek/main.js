// The bar on top of a peeked terminal: status mark, name, tool, parent when it
// has one, space › tab, Next waiting when other agents need you, Open or Keep as
// tab, and a close button. Props: { terminal, bar, overlay }.

import { View, div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { agents, terminals, panes, spaces, run, theme, props, closeOverlay, shared, setShared, checking, window } from "herdr";
import { openPeek } from "./open.js";
import { machineOfAddress, selectedMachine } from "./machine.js";

function toolLabel(program, template) {
  const name = program?.name ?? "";
  return template ? (name && name !== template ? `${name} · ${template}` : template) : name;
}

// Terminal titles carry harness decoration: Claude's spinner glyph, OpenCode's "OC | ".
const clean = (title) => (title ?? "").replace(/^[^\p{L}\p{N}]+/u, "").replace(/^OC \| /, "").trim();

function cardName(a, tab) {
  return a.pane_name || (tab?.named ? a.tab_name : "") || clean(a.title) || a.program?.name || a.tab_name;
}

export default class PeekBar extends View {
  // Esc belongs to the peeked terminal, so ⌘W closes the peek: hd-bar reads
  // which overlay is open from shared "hd.peek".
  init() {
    const { bar, overlay } = props() ?? {};
    if (bar && overlay && !checking()) setShared("hd.peek", overlay);
  }

  async close() {
    const { overlay } = props() ?? {};
    if (overlay && shared("hd.peek") === overlay) setShared("hd.peek", null);
  }

  term() {
    return terminals().find((t) => t.address === props()?.terminal);
  }

  status() {
    const addr = props()?.terminal;
    const a = agents().find((x) => x.address === addr);
    if (a) return a.status;
    const s = this.term()?.status;
    return s === "error" ? "blocked" : s === "done" ? "idle" : s ?? null;
  }

  // A pane stays on its terminal's machine (terminal.keep refuses another one's space).
  keepSpace(terminal, parent) {
    const machine = terminal?.includes("/") ? terminal.split("/")[0] : null;
    const all = spaces();
    const shown = all.find((s) => s.active) ?? all[0];
    if ((shown?.machine ?? null) === machine) return shown;
    const there = all.filter((s) => (s.machine ?? null) === machine);
    if (there.length < 2) return there[0];
    const allPanes = panes();
    const allTerminals = terminals();
    const seen = new Set();
    while (parent && !seen.has(parent)) {
      seen.add(parent);
      const tab = allPanes.find((p) => p.terminal === parent)?.tab;
      const space = there.find((s) => s.tabs.some((c) => c.id === tab));
      if (space) return space;
      parent = allTerminals.find((t) => t.address === parent)?.parent;
    }
    return there[0];
  }

  // The space and tab a terminal belongs to, walking up to its parent for sub-agents.
  where(address, a) {
    if (a) return { space: a.space_name, tab: a.tab_name };
    const allPanes = panes();
    const allTerminals = terminals();
    const allSpaces = spaces();
    const seen = new Set();
    let cur = address;
    while (cur && !seen.has(cur)) {
      seen.add(cur);
      const pane = allPanes.find((p) => p.terminal === cur);
      if (pane) {
        for (const s of allSpaces) {
          const tab = s.tabs.find((c) => c.id === pane.tab);
          if (tab) return { space: s.name, tab: tab.name };
        }
      }
      cur = allTerminals.find((t) => t.address === cur)?.parent;
    }
    return null;
  }

  mark(t, status, size = 16) {
    const slot = h_flex().w(size).h(20).flex_none().items_center().justify_center();
    if (status === "working") return slot.child(div().size(9).flex_none().rounded_full().border(2).border_color(t.working));
    if (status === "blocked") return slot.child(div().size(8).rounded_full().bg(t.blocked));
    if (status === "done") return slot.child(div().size(8).rounded_full().bg(t.done));
    if (status === "idle") return slot.child(div().size(7).rounded_full().border(1.5).border_color(t.idle ?? t.dim));
    return slot.child(div().text_color(t.dim).child("·"));
  }

  button(t, id, child, onClick, kind = "plain") {
    const ghost = kind === "ghost";
    return h_flex().id(id).h(28).px(ghost ? 0 : 12).when(ghost, (el) => el.w(28).justify_center()).flex_none().items_center().rounded(6)
      .text_size(12).cursor_pointer().border(1)
      .border_color(ghost ? "#00000000" : t.border)
      .bg(ghost ? "#00000000" : t.raised)
      .text_color(ghost ? t.dim : t.foreground)
      .hover((s) => s.border_color(t.dim).text_color(t.foreground))
      .on_click((_e, cx) => { cx.stop_propagation(); onClick(cx); })
      .child(child);
  }

  open(address, a, overlay) {
    const home = panes().find((p) => p.terminal === address);
    let space = a?.space;
    let tab = a?.tab;
    const pane = a?.pane ?? home?.pane;
    if (!space || !tab) {
      for (const s of spaces()) {
        const t = s.tabs.find((c) => c.id === home?.tab);
        if (t) { space = s.id; tab = t.id; break; }
      }
    }
    if (!pane) return;
    run("layout.switch", { name: "workspace" });
    if (space) run("space.select", { id: space });
    if (tab) run("tab.select", { id: tab });
    run("pane.focus", { pane });
    closeOverlay(overlay);
  }

  render() {
    const t = theme();
    const p = props() ?? {};
    const { terminal: address, overlay } = p;
    const k = this.term();
    const a = agents().find((x) => x.address === address);
    const st = this.status();
    const program = k?.program ?? a?.program;
    const tool = toolLabel(program, k?.template);
    const parent = k?.parent ? terminals().find((x) => x.address === k.parent) : null;
    const parentLabel = k?.parent ? `sub-agent of ${parent?.name || k.parent}` : null;
    const tab = a ? spaces().find((s) => s.id === a.space)?.tabs.find((c) => c.id === a.tab) : null;
    const name = a ? cardName(a, tab) : (k?.name || clean(k?.title) || k?.template || k?.program?.name || address || "");
    const loc = this.where(address, a);
    const home = panes().some((x) => x.terminal === address);
    const space = home ? null : this.keepSpace(address, k?.parent);
    const others = agents().filter((x) => x.status === "blocked" && x.address !== address
      && machineOfAddress(x.address) === selectedMachine());

    const where = loc
      ? h_flex().min_w(0).gap(4).items_center().text_size(11).text_color(t.dim)
          .child(div().flex_none().child(loc.space))
          .child(div().flex_none().child("›"))
          .child(div().min_w(0).truncate().child(loc.tab))
      : null;

    const left = h_flex().flex_1().min_w(0).gap(8).items_center()
      .child(this.mark(t, st))
      .child(div().min_w(0).truncate().font_semibold().text_color(t.foreground).child(name))
      .when(Boolean(tool), (el) => el.child(div().flex_none().text_color(t.dim).child(tool)))
      .when(Boolean(parentLabel), (el) => el.child(div().min_w(0).truncate().text_color(t.dim).child(parentLabel)))
      .when(Boolean(where), (el) => el.child(where));

    const right = h_flex().flex_none().gap(8).items_center()
      .when(others.length > 0, (el) => el.child(
        this.button(t, "next", `Next waiting (${others.length})`, () => {
          const next = others[0];
          closeOverlay(overlay);
          openPeek(next.address);
        })))
      .when(home, (el) => el.child(
        this.button(t, "open", "Open", () => this.open(address, a, overlay))))
      .when(!home && Boolean(space), (el) => el.child(
        this.button(t, "keep", "Keep as tab", () => {
          if (space && !space.active) run("space.select", { id: space.id });
          run("terminal.keep", { terminal: address });
          closeOverlay(overlay);
        })))
      .child(this.button(t, "close", svg("mods/workspace-chrome/x.svg").size(14), () => closeOverlay(overlay), "ghost").tooltip(window()?.platform === "macos" ? "Close (⌘W)" : "Close (Ctrl+Shift+W)"));

    return h_flex().id("peek-bar").size_full().px(12).gap(8).items_center().bg(t.surface)
      .border_b(1).border_color(t.border).text_size(12)
      .child(left)
      .child(right);
  }
}

// The title bar on top of the Inbox and Workspace layouts: the view switch
// (with how many agents need you), and New on the right. Drags the window.

import { View, div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { agents, run, spaces, theme, shared, setShared, openOverlay, closeOverlay, nextCommand, checking, window, settings, layout } from "herdr";
import { ensureServer } from "./start.js";
import { machineOfAddress, selectMachine, selectedMachine } from "./machine.js";

// The New button and its key (hd-bar.new in keys.json) open the same dialog.
const openNew = () => openOverlay({ mod: "hd-new", kind: "dialog", width: 560, height: 600 });
const openPair = () => openOverlay({ mod: "hd-pair", kind: "dialog", width: 400, height: 660 });
const openMachines = () => openOverlay({ mod: "hd-side", kind: "popup", width: 230, height: 320, props: { menu: "machines" } });

const VIEWS = [["inbox", "Inbox", "1"], ["workspace", "Workspace", "2"], ["kanban", "Kanban", "3"]];

export default class Bar extends View {
  init(_props, cx) {
    this.activeSpace = spaces().find((s) => s.active)?.id ?? null;
    if (checking()) return;
    cx.spawn(async (cx) => { try { await ensureServer(cx); } catch {} });
    // Key commands. new: the New dialog. close (⌘W): an open peek (hd-peek), else the tab as usual.
    cx.spawn(async () => {
      for (;;) {
        const command = await nextCommand();
        if (command === "new") { openNew(); continue; }
        if (command !== "close") continue;
        const peek = shared("hd.peek");
        if (peek) { setShared("hd.peek", null); closeOverlay(peek); }
        else run("tab.close");
      }
    });
  }

  render() {
    const t = theme();
    const shown = shared("layout");
    const active = spaces().find((s) => s.active);
    const activeId = active?.id ?? null;
    if (activeId !== this.activeSpace) {
      this.activeSpace = activeId;
      const machine = active?.machine ?? null;
      if (active && !checking() && machine !== selectedMachine()) selectMachine(machine);
    }
    const selected = selectedMachine();
    const waiting = agents().filter((a) => machineOfAddress(a.address) === selected && a.status === "blocked").length;
    const w = window();
    const viewKey = w?.platform === "macos" ? "⌘" : "Ctrl+Alt+";
    const lights = w?.platform === "macos" && w.titlebar === "none" && !w.fullscreen
      ? ((layout()?.traffic_lights?.[0] ?? 14) + 64) / settings().zoom : 12;
    const seg = h_flex().p(2).gap(2).rounded(6).bg(t.raised).border(1).border_color(t.border).children(
      VIEWS.map(([name, label, key]) => {
        const on = shown === name;
        return h_flex().id(`view-${name}`).h(24).px(12).gap(8).items_center().rounded(4).cursor_pointer()
          .text_size(12).text_color(on ? t.foreground : t.muted)
          .when(on, (el) => el.bg(t.hover))
          .when(!on, (el) => el.hover((s) => s.text_color(t.foreground)))
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .on_click(() => { if (!on) run("layout.switch", { name }); })
          .child(label)
          .when(name === "inbox" && waiting > 0, (el) => el.child(
            div().px(6).rounded(9).text_size(11).font_semibold().bg(t.blocked).text_color(t.background).child(String(waiting))))
          .child(div().text_size(11).text_color(t.dim).child(viewKey + key));
      }));
    const machineBtn = h_flex().id("machine").h(28).px(12).gap(6).items_center().rounded(6).cursor_pointer()
      .text_size(12).tooltip(selected ?? "This computer")
      .when(selected === null, (el) => el.text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground)))
      .when(selected !== null, (el) => el.text_color(t.accent).bg(t.accent + "1a").hover((s) => s.bg(t.accent + "26")))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click(() => openMachines())
      .child(svg(`mods/workspace-chrome/${selected ? "server" : "monitor"}.svg`).size(14).flex_none())
      .when(selected !== null, (el) => el.child(selected))
      .child(svg("mods/workspace-chrome/chevron-down.svg").size(12).flex_none().text_color(t.dim));
    const phoneBtn = h_flex().id("phone").h(28).px(12).gap(6).items_center().rounded(6).cursor_pointer()
      .text_size(12).text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click(() => openPair())
      .child(svg("mods/hd-pair/phone.svg").size(14))
      .child("Phone");
    const newBtn = h_flex().id("new").h(28).px(12).gap(6).items_center().rounded(6).cursor_pointer()
      .text_size(12).text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click(() => openNew())
      .child(svg("mods/workspace-chrome/plus.svg").size(14))
      .child("New");
    return h_flex().id("root").size_full().items_center().pl(lights).pr(12).bg(t.surface).border_b(1).border_color(t.border)
      .child(div().flex_1())
      .child(seg)
      .child(h_flex().flex_1().justify_end().gap(4).child(machineBtn).child(phoneBtn).child(newBtn));
  }
}

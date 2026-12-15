// The card dialog. A strip of the board's sky runs across the top with the
// card's id and column. Under it the card is on the left (title, description,
// notes) and what you do with it on the right (column, agent, archive, delete).
// Title and description edits are saved with Save and checked against the
// card's rev.

import { div, svg, PathBuilder, Background } from "gpui-kit";
import { h_flex, v_flex, Input, InputState, TextareaState, Textarea } from "gpui-base";
import { checking, theme, terminals, agents, props, closeOverlay, openOverlay } from "herdr";
import {
  getCard, getBoard, getChanges, updateCard, moveCard, deleteCard,
  addNote, deleteNote,
} from "./api.js";
import { button, mark } from "./ui.js";
import { openMenu, deliverPick } from "./menu.js";
import { openPeek } from "./open.js";
import { sky } from "./sky.js";

const HERO = 116; // the sky strip's height

// A button stretched across the side column.
const wide = (el) => el.w_full().justify_center();
const wait = (cx, ms) => new Promise((resolve) => cx.timer.after(ms, () => resolve()));
const ago = (ms) => {
  if (!ms) return "";
  const s = Math.max(0, (Date.now() - ms) / 1000);
  if (s < 60) return "now";
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86400)}d`;
};

function liveTerminal(address) {
  const term = terminals().find((k) => k.address === address);
  return term && term.state === "live" ? term : null;
}

function statusOf(term, address) {
  const a = agents().find((k) => k.address === address);
  if (a) return a.status;
  const s = term?.status;
  return s === "error" ? "blocked" : s === "done" ? "idle" : (s ?? "idle");
}

export class CardDialog {
  constructor(cx) {
    this.cardId = props()?.card;
    this.card = null;
    this.board = null;
    this.rev = 0;
    this.error = "";
    this.loadError = "";
    this.conflict = false;
    this.hoveredNote = null;
    this.titleFocused = false;
    this.descFocused = false;
    this.noteFocused = false;
    this.handle = cx.focus_handle();

    this.title = InputState.new({ placeholder: "Title" });
    this.title.on("focus", (_e, cx) => { this.titleFocused = true; cx.notify(); });
    this.title.on("blur", (_e, cx) => { this.titleFocused = false; cx.notify(); });
    this.title.on("change", (_e, cx) => cx.notify());

    this.description = TextareaState.new({ placeholder: "Add a description", rows: 4 });
    this.description.on("focus", (_e, cx) => { this.descFocused = true; cx.notify(); });
    this.description.on("blur", (_e, cx) => { this.descFocused = false; cx.notify(); });
    this.description.on("change", (_e, cx) => cx.notify());

    this.note = TextareaState.new({ placeholder: "Add a note", rows: 3 });
    this.note.on("focus", (_e, cx) => { this.noteFocused = true; cx.notify(); });
    this.note.on("blur", (_e, cx) => { this.noteFocused = false; cx.notify(); });

    if (checking()) return;
    this.handle.focus();
    cx.timer.every(30000, (cx) => cx.notify());
    cx.spawn(async (cx) => this.loop(cx));
  }

  async loop(cx) {
    let loaded = false;
    for (;;) {
      try {
        if (!loaded) {
          await this.load();
          loaded = true;
          cx.notify();
        }
        const { rev } = await getChanges(this.rev);
        if (rev !== this.rev) {
          await this.load();
          cx.notify();
        } else if (this.loadError) {
          this.loadError = "";
          cx.notify();
        }
      } catch (e) {
        if (e?.code === "not_found") {
          this.loadError = e?.message ?? "This card no longer exists.";
          cx.notify();
          return;
        }
        this.loadError = e?.message ?? String(e);
        cx.notify();
        await wait(cx, e?.code === "offline" ? 5000 : 2000);
      }
    }
  }

  async load() {
    const card = await getCard(this.cardId);
    const board = await getBoard(card.project_id);
    const dirty = this.card ? this.isDirty() : false;
    this.card = card;
    this.board = board;
    if (typeof board.rev === "number") this.rev = board.rev;
    this.loadError = "";
    if (!dirty) {
      this.title.set_value(card.title);
      this.description.set_value(card.description ?? "");
    }
  }

  isDirty() {
    const card = this.card;
    if (!card) return false;
    return (this.title.value() ?? "") !== card.title
      || (this.description.value() ?? "") !== (card.description ?? "");
  }

  applyCard(updated) {
    const dirty = this.card ? this.isDirty() : false;
    this.card = updated;
    if (!dirty) {
      this.title.set_value(updated.title);
      this.description.set_value(updated.description ?? "");
    }
  }

  fail(e, cx) {
    if (e?.code === "offline") this.loadError = e?.message ?? "The kanban server isn't running.";
    else this.error = e?.message ?? String(e);
    cx.notify();
  }

  mutate(cx, fn, apply) {
    cx.spawn(async (cx) => {
      try {
        const res = await fn();
        this.error = "";
        this.loadError = "";
        apply?.(res);
      } catch (e) {
        this.fail(e, cx);
        return;
      }
      cx.notify();
    });
  }

  save(cx) {
    const card = this.card;
    if (!card) return;
    const title = this.title.value() ?? "";
    const description = this.description.value() ?? "";
    cx.spawn(async (cx) => {
      try {
        const updated = await updateCard(card.id, { title, description, rev: card.rev });
        this.card = updated;
        this.title.set_value(updated.title);
        this.description.set_value(updated.description ?? "");
        this.conflict = false;
        this.error = "";
        this.loadError = "";
      } catch (e) {
        if (e?.code === "conflict") this.conflict = true;
        else this.fail(e, cx);
      }
      cx.notify();
    });
  }

  reloadCard(cx) {
    cx.spawn(async (cx) => {
      try {
        const card = await getCard(this.cardId);
        const board = await getBoard(card.project_id);
        this.card = card;
        this.board = board;
        if (typeof board.rev === "number") this.rev = Math.max(this.rev, board.rev);
        this.title.set_value(card.title);
        this.description.set_value(card.description ?? "");
        this.conflict = false;
        this.error = "";
        this.loadError = "";
      } catch (e) {
        this.fail(e, cx);
      }
      cx.notify();
    });
  }

  moveToColumn(card, columnId, cx) {
    this.mutate(cx, () => moveCard(card.id, columnId), (updated) => this.applyCard(updated));
  }

  unlink(card, cx) {
    this.mutate(cx, () => updateCard(card.id, { agent: null }), (updated) => this.applyCard(updated));
  }

  startAgent(card) {
    const project = this.board?.project;
    if (!project) return;
    const parts = [`Work on kanban card ${card.id}: ${card.title}`];
    if (card.description) parts.push(card.description);
    parts.push("The card is on the mc-kanban MCP server. Read it with get_card. Claim it with claim_card, giving your $HC_TERMINAL_ID as the agent. Add a note when you start, when you finish and when you are blocked, and move the card to the column that fits as you go.");
    const brief = parts.join("\n\n");
    closeOverlay(props().overlay);
    openOverlay({
      mod: "hd-new", kind: "dialog", width: 560, height: 600,
      props: { folder: project.folder, brief },
    });
  }

  submitNote(cx) {
    const card = this.card;
    if (!card) return;
    const body = this.note.value() ?? "";
    if (!body.trim()) return;
    this.mutate(cx, () => addNote(card.id, "you", body), (note) => {
      if (this.card) this.card = { ...this.card, notes: [...(this.card.notes ?? []), note] };
      this.note.set_value("");
      this.note.focus();
    });
  }

  removeNote(noteId, cx) {
    this.mutate(cx, () => deleteNote(noteId), () => {
      if (this.card) {
        this.card = { ...this.card, notes: (this.card.notes ?? []).filter((n) => n.id !== noteId) };
      }
      if (this.hoveredNote === noteId) this.hoveredNote = null;
    });
  }

  archive(card, cx) {
    cx.spawn(async (cx) => {
      try {
        await updateCard(card.id, { archived: true });
        closeOverlay(props().overlay);
        return;
      } catch (e) {
        this.fail(e, cx);
      }
      cx.notify();
    });
  }

  confirmDelete(card, cx) {
    openMenu(cx, {
      title: `Delete ${card.id}?`,
      note: "Its notes are deleted too. This can't be undone.",
      width: 260,
      items: [
        { label: "Delete", danger: true, run: (cx) => this.removeCard(card, cx) },
        { label: "Cancel", run: () => {} },
      ],
    });
  }

  removeCard(card, cx) {
    cx.spawn(async (cx) => {
      try {
        await deleteCard(card.id);
        closeOverlay(props().overlay);
        return;
      } catch (e) {
        this.fail(e, cx);
      }
      cx.notify();
    });
  }

  restore(card, cx) {
    this.mutate(cx, () => updateCard(card.id, { archived: false }), (updated) => this.applyCard(updated));
  }

  key(e, cx) {
    if (e.key === "escape") {
      cx.stop_propagation();
      closeOverlay(props().overlay);
    }
  }

  label(t, text, count) {
    return h_flex().flex_none().h(20).gap(6).items_center()
      .child(div().text_size(11).font_semibold().text_color(t.muted).child(text))
      .when(count !== undefined, (el) => el.child(div().text_size(11).text_color(t.dim).child(String(count))));
  }

  // A small pill over the sky strip.
  chip(t, children) {
    return h_flex().h(24).px(10).gap(6).flex_none().items_center().rounded(12)
      .bg("#0b0b16b3").border(1).border_color(t.border).text_size(12).text_color(t.foreground).children(children);
  }

  hero(t, card) {
    const column = (this.board?.columns ?? []).find((col) => col.id === card?.column_id);
    const fade = PathBuilder.fill().move_to("0%", "0%").line_to("100%", "0%").line_to("100%", "100%").line_to("0%", "100%").close().build();
    const chips = [this.chip(t, [div().font_semibold().child(card?.id ?? this.cardId ?? "")])];
    if (card?.archived) chips.push(this.chip(t, [div().text_color(t.muted).child("Archived")]));
    else if (column) chips.push(this.chip(t, [div().size(6).rounded_full().bg(t.accent), div().child(column.name)]));
    if (card?.updated_at) chips.push(div().flex_none().text_size(12).text_color(t.muted).child(`Updated ${ago(card.updated_at)}`));
    return div().id("card-hero").relative().w_full().h(HERO).flex_none().overflow_hidden().bg(t.chrome)
      .children(sky(this.width ? { width: this.width, height: HERO } : null, 0.22))
      .child(globalThis.window.paint_path(fade, Background.linear_gradient(180, `${t.popover}00`, t.popover))
        .absolute().left(0).bottom(0).w_full().h(64))
      .child(h_flex().absolute().left(20).right(20).bottom(12).gap(8).items_center().children(chips))
      .child(div().absolute().top(10).right(10).child(
        h_flex().id("card-close").size(28).items_center().justify_center().rounded(14).cursor_pointer()
          .bg("#0b0b16b3").text_color(t.muted).hover((st) => st.text_color(t.foreground))
          .on_click(() => closeOverlay(props().overlay))
          .child(svg("mods/workspace-chrome/x.svg").size(14))));
  }

  columnList(t, card) {
    return v_flex().flex_none().gap(2).children((this.board?.columns ?? []).map((col) => {
      const on = card.column_id === col.id;
      return h_flex().id(`card-col-${col.id}`).h(30).px(8).gap(8).flex_none().items_center().rounded(6).cursor_pointer()
        .text_size(12).text_color(on ? t.foreground : t.muted)
        .when(on, (el) => el.bg(t.selected))
        .when(!on, (el) => el.hover((st) => st.bg(t.hover).text_color(t.foreground)))
        .on_click((_e, cx) => { cx.stop_propagation(); if (!on) this.moveToColumn(card, col.id, cx); })
        .child(div().size(6).flex_none().rounded_full().bg(on ? t.accent : t.idle ?? t.dim))
        .child(div().min_w(0).truncate().child(col.name));
    }));
  }

  agentSection(t, card, cx) {
    const agent = card.agent;
    const archived = Boolean(card.archived);
    const start = () => button(t, "card-start-agent", "Start agent", () => this.startAgent(card));
    if (!agent) return archived ? null : h_flex().flex_none().items_center().child(start());
    const unlink = button(t, "card-unlink", "Unlink", (cx) => this.unlink(card, cx));
    const term = liveTerminal(agent);
    if (term) {
      return h_flex().flex_none().gap(8).items_center().flex_wrap()
        .child(mark(t, statusOf(term, agent)))
        .child(div().min_w(0).truncate().text_color(t.foreground).child(term.name || agent))
        .child(button(t, "card-peek", "Peek", () => openPeek(agent)))
        .child(unlink);
    }
    return h_flex().flex_none().gap(8).items_center().flex_wrap()
      .child(div().text_size(12).text_color(t.dim).child("agent ended"))
      .child(unlink)
      .when(!archived, (el) => el.child(start()));
  }

  // A note: who wrote it as a round initial, then the note in a bubble.
  noteRow(t, note, cx) {
    const hovered = this.hoveredNote === note.id;
    const mine = note.author === "you";
    return h_flex().id(`note-${note.id}`).flex_none().gap(10).items_start()
      .on_hover((h, cx) => {
        const was = this.hoveredNote;
        this.hoveredNote = h ? note.id : (was === note.id ? null : was);
        if (was !== this.hoveredNote) cx.notify();
      })
      .child(h_flex().size(26).flex_none().items_center().justify_center().rounded_full()
        .bg(mine ? t.selected : t.accent + "33").text_size(11).font_semibold()
        .text_color(mine ? t.muted : t.accent).child((note.author || "?").slice(0, 1).toUpperCase()))
      .child(v_flex().flex_1().min_w(0).px(12).py(8).gap(4).rounded(8).bg(t.background + "b3").border(1).border_color(t.border)
        .child(h_flex().h(18).gap(8).items_center()
          .child(div().flex_none().text_size(12).font_semibold().text_color(t.foreground).child(note.author))
          .child(div().flex_none().text_size(11).text_color(t.dim).child(ago(note.created_at)))
          .child(div().flex_1())
          .when(hovered, (el) => el.child(
            h_flex().id(`note-x-${note.id}`).size(18).flex_none().items_center().justify_center().rounded(4).cursor_pointer()
              .text_color(t.dim).hover((st) => st.bg(t.hover).text_color(t.foreground))
              .on_click((_e, cx) => { cx.stop_propagation(); this.removeNote(note.id, cx); })
              .child(svg("mods/workspace-chrome/x.svg").size(12)))))
        .child(div().text_size(13).text_color(t.foreground).line_height("19px").whitespace_normal().child(note.body)));
  }

  render(cx) {
    deliverPick();
    const t = theme();
    const card = this.card;
    const shell = v_flex().id("card-dialog").track_focus(this.handle)
      .on_key_down((e, cx) => this.key(e, cx))
      .on_size_change((size, cx) => {
        if (this.width === size.width) return;
        this.width = size.width;
        cx.notify();
      })
      .size_full().min_h(0).bg(t.popover).text_size(13)
      .child(this.hero(t, card));

    if (!card) {
      return shell.child(v_flex().flex_1().min_h(0).items_center().justify_center().text_size(12).text_color(t.dim)
        .child(this.loadError || "Loading cards…"));
    }

    const field = (focused) => (el) => el.rounded(8).border(1).border_color(focused ? t.accent : t.border)
      .bg(t.background + "b3").text_color(t.foreground);

    // ---- left: the card itself
    const main = [];
    main.push(Input.new(this.title).flex_none().w_full().h(42).px(10).items_center().rounded(8).border(1)
      .border_color(this.titleFocused ? t.accent : "#00000000").bg(this.titleFocused ? t.background + "b3" : "#00000000")
      .text_size(19).font_semibold().text_color(t.foreground));
    main.push(field(this.descFocused)(Textarea.new(this.description).flex_none().w_full().h(176).px(12).py(10).text_size(13)));
    if (this.isDirty()) {
      main.push(h_flex().flex_none().justify_end()
        .child(button(t, "card-save", "Save", (cx) => this.save(cx), "primary")));
    }
    if (this.conflict) {
      main.push(h_flex().flex_none().gap(8).items_center().flex_wrap()
        .child(div().text_size(12).text_color(t.blocked).child("This card changed while you were editing."))
        .child(button(t, "card-reload", "Reload", (cx) => this.reloadCard(cx)))
        .child(button(t, "card-keep-editing", "Keep editing", (cx) => { this.conflict = false; cx.notify(); })));
    }

    const notes = card.notes ?? [];
    main.push(v_flex().flex_none().pt(8).gap(10)
      .child(this.label(t, "Notes", notes.length || undefined))
      .children(notes.map((note) => this.noteRow(t, note, cx)))
      .child(h_flex().flex_none().gap(8).items_end()
        .child(field(this.noteFocused)(Textarea.new(this.note).flex_1().min_w(0).h(72).px(12).py(10).text_size(13)))
        .child(button(t, "card-add-note", "Add note", (cx) => this.submitNote(cx)))));

    const message = this.error || this.loadError;
    if (message) main.push(div().flex_none().text_size(12).text_color(t.blocked).child(message));

    // ---- right: what you do with it
    const side = [];
    if (!card.archived) {
      side.push(v_flex().flex_none().gap(6).child(this.label(t, "Column")).child(this.columnList(t, card)));
    }
    const agentSection = this.agentSection(t, card, cx);
    if (agentSection) side.push(v_flex().flex_none().gap(8).child(this.label(t, "Agent")).child(agentSection));
    side.push(div().flex_1());
    side.push(v_flex().flex_none().gap(8)
      .when(card.archived, (el) => el.child(wide(button(t, "card-restore", "Restore", (cx) => this.restore(card, cx)))))
      .when(!card.archived, (el) => el.child(wide(button(t, "card-archive", "Archive", (cx) => this.archive(card, cx)))))
      .child(wide(button(t, "card-delete", "Delete", (cx) => this.confirmDelete(card, cx), "danger"))));

    shell.child(h_flex().flex_1().min_h(0).items_stretch()
      .child(v_flex().id("card-body").flex_1().min_w(0).min_h(0).px(20).pt(8).pb(20).gap(12)
        .overflow_y_scrollbar().children(main))
      .child(v_flex().id("card-side").w(232).flex_none().min_h(0).p(16).gap(20)
        .bg(t.chrome + "80").border_l(1).border_color(t.border).children(side)));
    return shell;
  }
}

// The card dialog: title and description editing with rev conflict handling,
// column pills, agent controls, notes, archive and delete.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex, InputState, TextareaState, Textarea } from "gpui-base";
import { checking, theme, terminals, agents, props, closeOverlay, openOverlay } from "herdr";
import {
  getCard, getBoard, getChanges, updateCard, moveCard, deleteCard,
  addNote, deleteNote,
} from "./api.js";
import { button, mark, inputField, confirmBox } from "./ui.js";
import { openPeek } from "./open.js";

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
    this.confirmDelete = false;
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
      mod: "hd-new", kind: "dialog", modal: true, width: 560, height: 600,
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

  label(t, text) {
    return div().flex_none().pt(12).pb(4).text_size(11).text_color(t.dim).child(text);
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

  noteRow(t, note, cx) {
    const hovered = this.hoveredNote === note.id;
    return v_flex().id(`note-${note.id}`).flex_none().gap(2).py(6)
      .on_hover((h, cx) => {
        const was = this.hoveredNote;
        this.hoveredNote = h ? note.id : (was === note.id ? null : was);
        if (was !== this.hoveredNote) cx.notify();
      })
      .child(h_flex().h(20).gap(8).items_center()
        .child(div().flex_none().text_size(12).font_semibold().text_color(t.muted).child(note.author))
        .child(div().flex_none().text_size(11).text_color(t.dim).child(ago(note.created_at)))
        .child(div().flex_1())
        .when(hovered, (el) => el.child(
          h_flex().id(`note-x-${note.id}`).w(20).h(20).flex_none().items_center().justify_center().rounded(4).cursor_pointer()
            .text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground))
            .on_click((_e, cx) => { cx.stop_propagation(); this.removeNote(note.id, cx); })
            .child(svg("mods/workspace-chrome/x.svg").size(12)))))
      .child(div().text_size(13).text_color(t.foreground).line_height("18px").whitespace_normal().child(note.body));
  }

  render(cx) {
    const t = theme();
    const card = this.card;
    const shell = v_flex().id("card-dialog").track_focus(this.handle)
      .on_key_down((e, cx) => this.key(e, cx))
      .size_full().min_h(0).p(16).bg(t.popover).text_size(13);

    const header = h_flex().flex_none().items_center().justify_between().pb(8)
      .child(div().text_size(12).text_color(t.dim).child(card?.id ?? this.cardId ?? ""))
      .child(button(t, "card-close", svg("mods/workspace-chrome/x.svg").size(14),
        () => closeOverlay(props().overlay), "ghost"));
    shell.child(header);

    if (!card) {
      return shell.child(v_flex().flex_1().min_h(0).items_center().justify_center().text_size(12).text_color(t.dim)
        .child(this.loadError || "Loading cards…"));
    }

    const body = [];
    body.push(inputField(t, this.title, this.titleFocused).w_full());
    body.push(div().flex_none().h(8));
    body.push(Textarea.new(this.description).flex_none().w_full().h(120).px(10).py(8).rounded(6).border(1)
      .border_color(this.descFocused ? t.accent : t.input).bg(t.background).text_size(12).text_color(t.foreground));
    if (this.isDirty()) {
      body.push(h_flex().flex_none().justify_end().pt(8)
        .child(button(t, "card-save", "Save", (cx) => this.save(cx), "primary")));
    }
    if (this.conflict) {
      body.push(h_flex().flex_none().pt(8).gap(8).items_center().flex_wrap()
        .child(div().text_size(12).text_color(t.blocked).child("This card changed while you were editing."))
        .child(button(t, "card-reload", "Reload", (cx) => this.reloadCard(cx)))
        .child(button(t, "card-keep-editing", "Keep editing", (cx) => { this.conflict = false; cx.notify(); })));
    }

    if (!card.archived) {
      body.push(this.label(t, "Column"));
      body.push(h_flex().flex_none().flex_wrap().gap(6).children((this.board?.columns ?? []).map((col) => {
        const on = card.column_id === col.id;
        return h_flex().id(`card-col-${col.id}`).h(28).px(12).flex_none().items_center().rounded(6).cursor_pointer()
          .text_size(12).text_color(on ? t.foreground : t.muted)
          .when(on, (el) => el.bg(t.hover))
          .when(!on, (el) => el.hover((s) => s.text_color(t.foreground)))
          .on_click((_e, cx) => { cx.stop_propagation(); if (!on) this.moveToColumn(card, col.id, cx); })
          .child(col.name);
      })));
    }

    const agentSection = this.agentSection(t, card, cx);
    if (agentSection) {
      body.push(this.label(t, "Agent"));
      body.push(agentSection);
    }

    body.push(this.label(t, "Notes"));
    if (card.notes?.length) {
      body.push(v_flex().flex_none().gap(8).children(card.notes.map((note) => this.noteRow(t, note, cx))));
    }
    body.push(h_flex().flex_none().pt(8).gap(8).items_end()
      .child(Textarea.new(this.note).flex_1().min_w(0).h(72).px(10).py(8).rounded(6).border(1)
        .border_color(this.noteFocused ? t.accent : t.input).bg(t.background).text_size(12).text_color(t.foreground))
      .child(button(t, "card-add-note", "Add note", (cx) => this.submitNote(cx))));

    const message = this.error || this.loadError;
    if (message) {
      body.push(div().flex_none().pt(8).text_size(12).text_color(t.blocked).child(message));
    }

    shell.child(v_flex().id("card-body").flex_1().min_h(0).overflow_y_scrollbar().children(body));

    if (this.confirmDelete) {
      shell.child(v_flex().flex_none().pt(12).child(confirmBox(t, {
        title: `Delete ${card.id}?`,
        note: "Its notes are deleted too. This can't be undone.",
        actions: [
          { id: "card-del-cancel", label: "Cancel", onClick: (cx) => { this.confirmDelete = false; cx.notify(); } },
          {
            id: "card-del-ok", label: "Delete", kind: "danger",
            onClick: (cx) => {
              this.confirmDelete = false;
              cx.notify();
              this.removeCard(card, cx);
            },
          },
        ],
      })));
    } else {
      shell.child(h_flex().flex_none().pt(12).gap(8).justify_end()
        .when(card.archived, (el) => el.child(button(t, "card-restore", "Restore", (cx) => this.restore(card, cx))))
        .when(!card.archived, (el) => el.child(button(t, "card-archive", "Archive", (cx) => this.archive(card, cx))))
        .child(button(t, "card-delete", "Delete", (cx) => { this.confirmDelete = true; cx.notify(); }, "danger")));
    }
    return shell;
  }
}

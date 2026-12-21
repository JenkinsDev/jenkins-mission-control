// The card dialog. A strip of the board's sky runs across the top with the
// card's id and column. Under it the card is on the left (title, description,
// notes) and what you do with it on the right (priority, column, features,
// links, agent, archive, delete).
// The description and the notes show as rendered Markdown. A double click turns
// the description, or a note you wrote, into an editor. Title and description
// edits are saved with Save and checked against the card's rev.

import { div, svg, PathBuilder, Background } from "gpui-kit";
import { h_flex, v_flex, Input, InputState, TextareaState, Textarea, TextView } from "gpui-base";
import { checking, theme, terminals, agents, props, closeOverlay, openOverlay } from "herdr";
import {
  getCard, getBoard, getChanges, updateCard, moveCard, deleteCard,
  addNote, updateNote, deleteNote, addLink, deleteLink, createFeature,
  addItems, updateItem, deleteItem,
} from "./api.js";
import { button, mark, inputField, priorityColor, priorityName } from "./ui.js";
import { rankOf, PRIORITIES } from "./graph.js";
import { openMenu, deliverPick } from "./menu.js";
import { openPeek } from "./open.js";
import { startAgentOn } from "./agent.js";
import { sky } from "./sky.js";
import { featuresOfCard, orderFeatures, stateText, toggleSlug } from "./features.js";
import { featureFields, featureForm, resetFields, readFields } from "./featurelist.js";
import { KIND_CHOICES, kindLabel, countText, itemStatus, historyRow } from "./items.js";
import { selectedMachine } from "./machine.js";

const HERO = 116; // the sky strip's height
// The three ways a card can be linked. `mine` picks the links of that kind from
// the card's own, `make` gives the link to add as [kind, from, to].
const LINKS = [
  { key: "needs", label: "Needs", mine: (l, id) => l.kind === "needs" && l.from === id, make: (id, other) => ["needs", id, other] },
  { key: "needed", label: "Needed by", mine: (l, id) => l.kind === "needs" && l.to === id, make: (id, other) => ["needs", other, id] },
  { key: "with", label: "Goes with", mine: (l) => l.kind === "with", make: (id, other) => ["with", id, other] },
];
const FOUND = 6; // how many cards the link search lists

const ME = "you"; // the author of notes written in this dialog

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
    this.machine = selectedMachine();
    this.closed = false;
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

    this.editingDesc = false;
    this.editingNote = null; // the id of the note being edited
    this.noteEdit = TextareaState.new({ rows: 4 });
    this.noteEditFocused = false;
    this.noteEdit.on("focus", (_e, cx) => { this.noteEditFocused = true; cx.notify(); });
    this.noteEdit.on("blur", (_e, cx) => { this.noteEditFocused = false; cx.notify(); });

    this.note = TextareaState.new({ placeholder: "Add a note", rows: 3 });
    this.note.on("focus", (_e, cx) => { this.noteFocused = true; cx.notify(); });
    this.note.on("blur", (_e, cx) => { this.noteFocused = false; cx.notify(); });

    this.hoveredItem = null;
    this.itemFocused = false;
    this.itemKind = "todo";
    this.item = InputState.new({ placeholder: "Add an item" });
    this.item.on("focus", (_e, cx) => { this.itemFocused = true; cx.notify(); });
    this.item.on("blur", (_e, cx) => { this.itemFocused = false; cx.notify(); });
    this.item.on("submit", (_e, cx) => this.submitItem(cx));

    this.pickingFeatures = false;
    this.newFeature = false;
    this.featureError = "";
    this.featureBusy = false;
    this.featureFields = featureFields((cx) => this.createFeature(cx));

    this.linking = null; // the key of the LINKS entry a card is being picked for
    this.linkError = "";
    this.findFocused = false;
    this.find = InputState.new({ placeholder: "Find a card" });
    this.find.on("focus", (_e, cx) => { this.findFocused = true; cx.notify(); });
    this.find.on("blur", (_e, cx) => { this.findFocused = false; cx.notify(); });
    this.find.on("change", (_e, cx) => cx.notify());
    this.find.on("submit", (_e, cx) => {
      const first = this.linkChoices()[0];
      if (first) this.link(first.id, cx);
    });

    if (checking()) return;
    this.handle.focus();
    cx.timer.every(30000, (cx) => cx.notify());
    cx.spawn(async (cx) => this.loop(cx));
  }

  async loop(cx) {
    let loaded = false;
    for (;;) {
      if (this.closed) return;
      try {
        if (!loaded) {
          await this.load();
          if (this.closed) return;
          loaded = true;
          cx.notify();
        }
        const { rev } = await getChanges(this.rev);
        if (this.closed) return;
        if (rev !== this.rev) {
          await this.load();
          if (this.closed) return;
          cx.notify();
        } else if (this.loadError) {
          this.loadError = "";
          cx.notify();
        }
      } catch (e) {
        if (this.closed) return;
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
    if (this.closed) return;
    const board = await getBoard(card.project_id);
    if (this.closed) return;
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
        this.editingDesc = false;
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
        this.editingDesc = false;
        this.conflict = false;
        this.error = "";
        this.loadError = "";
      } catch (e) {
        this.fail(e, cx);
      }
      cx.notify();
    });
  }

  editDescription(cx) {
    if (this.editingDesc || !this.card) return;
    this.editingDesc = true;
    cx.notify();
    cx.timer.after(100, () => this.description.focus());
  }

  // Leaves the description editor and drops what was typed. The title is left alone.
  cancelDescription(cx) {
    this.editingDesc = false;
    this.conflict = false;
    this.description.set_value(this.card?.description ?? "");
    this.handle.focus();
    cx.notify();
  }

  cancelNote(cx) {
    this.editingNote = null;
    this.handle.focus();
    cx.notify();
  }

  editNote(note, cx) {
    if (note.author !== ME || this.editingNote === note.id) return;
    this.editingNote = note.id;
    this.noteEdit.set_value(note.body);
    cx.notify();
    cx.timer.after(100, () => this.noteEdit.focus());
  }

  saveNote(note, cx) {
    const body = this.noteEdit.value() ?? "";
    if (!body.trim()) return;
    this.mutate(cx, () => updateNote(note.id, body), (updated) => {
      if (this.card) {
        this.card = { ...this.card, notes: (this.card.notes ?? []).map((n) => (n.id === updated.id ? updated : n)) };
      }
      this.editingNote = null;
    });
  }

  moveToColumn(card, columnId, cx) {
    this.mutate(cx, () => moveCard(card.id, columnId), (updated) => this.applyCard(updated));
  }

  priorityMenu(card, cx) {
    openMenu(cx, {
      items: [0, 1, 2, 3, 4].map((rank) => ({
        label: priorityName(rank), separated: rank === PRIORITIES.length,
        run: (cx) => this.mutate(cx, () => updateCard(card.id, { priority: PRIORITIES[rank] ?? null }),
          (updated) => this.applyCard(updated)),
      })),
    });
  }

  // ---- features: the card's list is always sent whole

  setFeatures(slugs, cx, after) {
    const card = this.card;
    if (!card || this.featureBusy) return;
    this.featureBusy = true;
    cx.spawn(async (cx) => {
      try {
        this.applyCard(await updateCard(card.id, { features: slugs }));
        this.featureError = "";
        after?.();
      } catch (e) {
        this.featureError = e?.message ?? String(e);
      }
      this.featureBusy = false;
      cx.notify();
    });
  }

  toggleFeature(slug, cx) {
    if (this.card) this.setFeatures(toggleSlug(this.card.features, slug), cx);
  }

  openNewFeature(cx) {
    this.newFeature = true;
    this.featureError = "";
    resetFields(this.featureFields, cx, () => this.newFeature);
    cx.notify();
  }

  closeNewFeature(cx) {
    this.newFeature = false;
    this.featureError = "";
    this.handle.focus();
    cx.notify();
  }

  // Makes the feature, then puts this card in it.
  createFeature(cx) {
    const card = this.card;
    if (!card || this.featureBusy) return;
    const { slug, title, missing } = readFields(this.featureFields);
    if (missing) { this.featureError = missing; cx.notify(); return; }
    this.featureBusy = true;
    cx.spawn(async (cx) => {
      try {
        await createFeature(card.project_id, slug, title);
        this.featureBusy = false;
        this.setFeatures([...(card.features ?? []), slug], cx, () => { this.newFeature = false; });
      } catch (e) {
        this.featureBusy = false;
        this.featureError = e?.message ?? String(e);
      }
      cx.notify();
    });
  }

  // ---- links to other cards

  startLinking(key, cx) {
    this.linking = key;
    this.linkError = "";
    this.find.set_value("");
    cx.notify();
    cx.timer.after(100, () => { if (this.linking === key) this.find.focus(); });
  }

  stopLinking(cx) {
    this.linking = null;
    this.linkError = "";
    this.handle.focus();
    cx.notify();
  }

  // The cards the search offers: on the board, not this one, not linked to it yet.
  linkChoices() {
    const card = this.card;
    if (!card || !this.board) return [];
    const taken = new Set([card.id, ...(card.links ?? []).flatMap((l) => [l.from, l.to])]);
    const words = (this.find.value() ?? "").trim().toLowerCase();
    return this.board.columns.filter((col) => !col.done).flatMap((col) => col.cards)
      .filter((c) => !taken.has(c.id) && `${c.id} ${c.title}`.toLowerCase().includes(words))
      .slice(0, FOUND);
  }

  // Adds or removes a link, then reads the card again. A refusal shows in the links.
  changeLink(fn, cx) {
    cx.spawn(async (cx) => {
      try {
        await fn();
        this.linking = null;
        this.linkError = "";
        await this.load();
        this.handle.focus();
      } catch (e) {
        this.linkError = e?.message ?? String(e);
      }
      cx.notify();
    });
  }

  link(otherId, cx) {
    const way = LINKS.find((w) => w.key === this.linking);
    if (way) this.changeLink(() => addLink(...way.make(this.card.id, otherId)), cx);
  }

  openOther(id) {
    closeOverlay(props().overlay);
    openOverlay({ mod: "hd-kanban", kind: "dialog", width: 800, height: 0.84, props: { view: "card", card: id } });
  }

  unlink(card, cx) {
    this.mutate(cx, () => updateCard(card.id, { agent: null }), (updated) => this.applyCard(updated));
  }

  startAgent(card) {
    const project = this.board?.project;
    if (!project) return;
    closeOverlay(props().overlay);
    startAgentOn(card, project);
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
      if (this.editingNote === noteId) this.editingNote = null;
    });
  }

  // ---- checklist items: tick, skip, reopen, remove and add

  toggleItem(item, cx) {
    this.setItemState(item, item.state === "done" ? "open" : "done", cx);
  }

  setItemState(item, state, cx) {
    this.mutate(cx, () => updateItem(item.id, { state }), (updated) => this.applyCard(updated));
  }

  removeItem(item, cx) {
    this.mutate(cx, () => deleteItem(item.id), () => {
      if (this.card) {
        this.card = { ...this.card, items: (this.card.items ?? []).filter((i) => i.id !== item.id) };
      }
      if (this.hoveredItem === item.id) this.hoveredItem = null;
    });
  }

  itemMenu(item, cx) {
    const items = [];
    if (item.state === "open") items.push({ label: "Skip", run: (cx) => this.setItemState(item, "skipped", cx) });
    else items.push({ label: "Reopen", run: (cx) => this.setItemState(item, "open", cx) });
    items.push({ label: "Remove", danger: true, separated: true, run: (cx) => this.removeItem(item, cx) });
    openMenu(cx, { items });
  }

  submitItem(cx) {
    const card = this.card;
    if (!card) return;
    const text = (this.item.value() ?? "").trim();
    if (!text) return;
    this.mutate(cx, () => addItems(card.id, [{ text, kind: this.itemKind }]), (updated) => {
      this.applyCard(updated);
      this.item.set_value("");
      this.item.focus();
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
    if (e.key !== "escape") return;
    cx.stop_propagation();
    // Esc leaves an editor first; a second Esc closes the dialog.
    if (this.newFeature) this.closeNewFeature(cx);
    else if (this.pickingFeatures) { this.pickingFeatures = false; cx.notify(); }
    else if (this.linking) this.stopLinking(cx);
    else if (this.editingNote !== null) this.cancelNote(cx);
    else if (this.editingDesc) this.cancelDescription(cx);
    else closeOverlay(props().overlay);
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

  prioritySection(t, card) {
    const rank = rankOf(card);
    return h_flex().id("card-priority").h(30).px(8).gap(8).flex_none().items_center().rounded(6).cursor_pointer()
      .bg(t.selected).text_size(12).text_color(t.foreground).hover((st) => st.bg(t.raised))
      .on_click((_e, cx) => { cx.stop_propagation(); this.priorityMenu(card, cx); })
      .child(div().size(8).flex_none().rounded_full().bg(priorityColor(t, rank)))
      .child(div().flex_1().min_w(0).truncate().child(priorityName(rank)))
      .child(svg("mods/workspace-chrome/chevron-down.svg").size(12).text_color(t.dim));
  }

  linkRow(t, card, link) {
    const id = link.from === card.id ? link.to : link.from;
    const column = (this.board?.columns ?? []).find((col) => col.cards.some((c) => c.id === id));
    const other = column?.cards.find((c) => c.id === id) ?? (this.board?.archived ?? []).find((c) => c.id === id);
    const finished = !column || column.done;
    return h_flex().id(`link-${link.id}`).h(28).pl(8).pr(4).gap(8).flex_none().items_center().rounded(6).cursor_pointer()
      .text_size(12).hover((st) => st.bg(t.hover))
      .on_click((_e, cx) => { cx.stop_propagation(); this.openOther(id); })
      .child(div().flex_none().text_color(t.dim).child(id))
      .child(div().flex_1().min_w(0).truncate().text_color(finished ? t.dim : t.foreground).child(other?.title ?? ""))
      .when(finished, (el) => el.child(div().flex_none().text_size(11).text_color(t.dim).child(column ? "Done" : "Archived")))
      .when(!card.archived, (el) => el.child(
        h_flex().id(`link-x-${link.id}`).size(20).flex_none().items_center().justify_center().rounded(4)
          .text_color(t.dim).hover((st) => st.bg(t.hover).text_color(t.foreground))
          .on_click((_e, cx) => { cx.stop_propagation(); this.changeLink(() => deleteLink(link.id), cx); })
          .child(svg("mods/workspace-chrome/x.svg").size(12))));
  }

  linkSection(t, card, way) {
    const links = (card.links ?? []).filter((l) => way.mine(l, card.id));
    const picking = this.linking === way.key;
    const choices = picking ? this.linkChoices() : [];
    return v_flex().flex_none().gap(2)
      .child(h_flex().flex_none().h(24).items_center()
        .child(this.label(t, way.label)).child(div().flex_1())
        .when(!card.archived, (el) => el.child(
          h_flex().id(`link-add-${way.key}`).size(22).flex_none().items_center().justify_center().rounded(4).cursor_pointer()
            .text_color(t.dim).hover((st) => st.bg(t.hover).text_color(t.foreground))
            .on_click((_e, cx) => { cx.stop_propagation(); if (picking) this.stopLinking(cx); else this.startLinking(way.key, cx); })
            .child(svg(`mods/workspace-chrome/${picking ? "x" : "plus"}.svg`).size(12)))))
      .children(links.map((link) => this.linkRow(t, card, link)))
      .when(picking, (el) => el
        .child(inputField(t, this.find, this.findFocused).w_full())
        .children(choices.map((c) => h_flex().id(`link-pick-${c.id}`).h(28).px(8).gap(8).flex_none().items_center().rounded(6).cursor_pointer()
          .text_size(12).hover((st) => st.bg(t.hover))
          .on_click((_e, cx) => { cx.stop_propagation(); this.link(c.id, cx); })
          .child(div().flex_none().text_color(t.dim).child(c.id))
          .child(div().min_w(0).truncate().text_color(t.foreground).child(c.title))))
        .when(!choices.length, (el) => el.child(div().px(8).py(4).text_size(12).text_color(t.dim).child("No cards found"))));
  }

  // The card's features, each with a cross to take it out, and the picker of
  // the project's unarchived features with New feature at its foot.
  featureSection(t, card) {
    const all = this.board?.features ?? [];
    const mine = featuresOfCard(card, all);
    const editable = !card.archived;
    const rows = mine.map((feature) => h_flex().id(`card-feature-${feature.id}`).flex_none().pl(10).pr(4).py(7).gap(8)
      .items_center().rounded(8).bg(t.surface).border(1).border_color(t.border)
      .child(v_flex().flex_1().min_w(0)
        .child(div().min_w(0).truncate().text_size(12.5).text_color(t.foreground).child(feature.title))
        .child(div().min_w(0).truncate().text_size(11.5).text_color(t.dim).child(feature.slug)))
      .when(editable, (el) => el.child(button(t, `card-feature-x-${feature.id}`, svg("mods/workspace-chrome/x.svg").size(12),
        (cx) => this.toggleFeature(feature.slug, cx), "ghost").tooltip(`Remove from ${feature.title}`))));
    const section = v_flex().flex_none().gap(6)
      .child(this.label(t, "Features", mine.length || undefined))
      .children(rows)
      .when(!mine.length, (el) => el.child(div().text_size(12).text_color(t.dim).child("Not in a feature.")));
    if (!editable) return section;
    if (this.newFeature) {
      return section.child(v_flex().flex_none().p(12).rounded(8).border(1).border_color(t.border).bg(t.background)
        .child(featureForm(t, "card-feature-new", this.featureFields, this.featureError,
          (cx) => this.closeNewFeature(cx), (cx) => this.createFeature(cx))));
    }
    const picking = this.pickingFeatures;
    const toggle = button(t, "card-features-pick",
      h_flex().gap(6).items_center()
        .child(svg(`mods/workspace-chrome/${picking ? "chevron-down" : "plus"}.svg`).size(14))
        .child(picking ? "Done" : "Add to a feature"),
      (cx) => { this.pickingFeatures = !picking; this.featureError = ""; cx.notify(); });
    const slugs = new Set(card.features ?? []);
    const choices = orderFeatures(all).map((feature) => {
      const on = slugs.has(feature.slug);
      return h_flex().id(`card-feature-pick-${feature.id}`).flex_none().px(8).py(6).gap(8).items_start().rounded(6).cursor_pointer()
        .hover((st) => st.bg(t.hover))
        .on_click((_e, cx) => { cx.stop_propagation(); this.toggleFeature(feature.slug, cx); })
        .child(h_flex().size(14).mt(2).flex_none().items_center().justify_center().rounded(4)
          .border(1.5).border_color(on ? t.accent : t.dim).when(on, (el) => el.bg(t.accent))
          .when(on, (el) => el.child(svg("mods/workspace-chrome/check.svg").size(10).text_color(t.chrome))))
        .child(v_flex().flex_1().min_w(0)
          .child(div().min_w(0).truncate().text_size(12.5).text_color(t.foreground).child(feature.title))
          .child(div().min_w(0).truncate().text_size(11.5).text_color(t.dim).child(feature.slug))
          .child(div().text_size(11.5).text_color(t.dim).child(stateText(feature))));
    });
    choices.push(h_flex().id("card-feature-pick-new").flex_none().px(8).py(6).gap(8).items_center().rounded(6).cursor_pointer()
      .text_size(12.5).text_color(t.muted).hover((st) => st.bg(t.hover).text_color(t.foreground))
      .on_click((_e, cx) => { cx.stop_propagation(); this.openNewFeature(cx); })
      .child(h_flex().size(14).flex_none().items_center().justify_center().child(svg("mods/workspace-chrome/plus.svg").size(14)))
      .child("New feature"));
    return section
      .child(h_flex().flex_none().items_center().child(toggle))
      .when(picking, (el) => el
        .child(v_flex().flex_none().p(4).rounded(8).border(1).border_color(t.border).bg(t.background).children(choices))
        .when((this.board?.archived_features ?? []).length > 0, (el) => el.child(div().text_size(11.5).line_height("16px")
          .text_color(t.dim).whitespace_normal().child("Archived features can't be picked. Restore one first."))))
      .when(this.featureError !== "", (el) => el.child(div().text_size(12).text_color(t.blocked).whitespace_normal().child(this.featureError)));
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

  // Markdown as it reads, in the dialog's text style.
  markdown(t, id, text) {
    return div().w_full().min_w(0).text_size(13).line_height("19px").text_color(t.foreground)
      .child(TextView.markdown(id, text).raw_html(false));
  }

  // A note: who wrote it as a round initial, then the note in a bubble. A double
  // click on a note you wrote edits it; other people's and agents' notes only read.
  noteRow(t, note, cx) {
    const hovered = this.hoveredNote === note.id;
    const mine = note.author === ME;
    const editing = this.editingNote === note.id;
    return h_flex().id(`note-${note.id}`).flex_none().gap(10).items_start()
      .on_hover((h, cx) => {
        const was = this.hoveredNote;
        this.hoveredNote = h ? note.id : (was === note.id ? null : was);
        if (was !== this.hoveredNote) cx.notify();
      })
      .child(h_flex().size(26).flex_none().items_center().justify_center().rounded_full()
        .bg(mine ? t.selected : t.accent + "33").text_size(11).font_semibold()
        .text_color(mine ? t.muted : t.accent).child((note.author || "?").slice(0, 1).toUpperCase()))
      .child(v_flex().id(`note-body-${note.id}`).flex_1().min_w(0).px(12).py(8).gap(4).rounded(8).bg(t.background + "b3").border(1).border_color(t.border)
        .when(mine && !editing, (el) => el.on_mouse_down("left", (e, cx) => { if (e.click_count === 2) this.editNote(note, cx); }))
        .child(h_flex().h(18).gap(8).items_center()
          .child(div().flex_none().text_size(12).font_semibold().text_color(t.foreground).child(note.author))
          .child(div().flex_none().text_size(11).text_color(t.dim).child(ago(note.created_at)))
          .when(mine && hovered && !editing, (el) => el.child(div().flex_none().text_size(11).text_color(t.dim).child("Double-click to edit")))
          .child(div().flex_1())
          .when(hovered && !editing, (el) => el.child(
            h_flex().id(`note-x-${note.id}`).size(18).flex_none().items_center().justify_center().rounded(4).cursor_pointer()
              .text_color(t.dim).hover((st) => st.bg(t.hover).text_color(t.foreground))
              .on_click((_e, cx) => { cx.stop_propagation(); this.removeNote(note.id, cx); })
              .child(svg("mods/workspace-chrome/x.svg").size(12)))))
        .when(!editing, (el) => el.child(this.markdown(t, `note-md-${note.id}`, note.body)))
        .when(editing, (el) => el
          .child(Textarea.new(this.noteEdit).flex_none().w_full().h(120).px(10).py(8).rounded(6).border(1)
            .border_color(this.noteEditFocused ? t.accent : t.border).bg(t.background).text_size(13).text_color(t.foreground))
          .child(h_flex().flex_none().pt(4).gap(8).justify_end()
            .child(button(t, `note-cancel-${note.id}`, "Cancel", (cx) => this.cancelNote(cx)))
            .child(button(t, `note-save-${note.id}`, "Save", (cx) => this.saveNote(note, cx), "primary")))));
  }

  itemRow(t, item, cx) {
    const hovered = this.hoveredItem === item.id;
    const done = item.state === "done";
    const skipped = item.state === "skipped";
    const label = kindLabel(item.kind);
    const status = itemStatus(item);
    const tick = h_flex().id(`item-tick-${item.id}`).size(16).flex_none().items_center().justify_center().rounded(4).cursor_pointer()
      .border(1).border_color(done ? t.accent : t.dim)
      .when(done, (el) => el.bg(t.accent))
      .when(skipped, (el) => el.bg(t.raised))
      .on_click((_e, cx) => { cx.stop_propagation(); this.toggleItem(item, cx); })
      .when(done, (el) => el.child(svg("mods/workspace-chrome/check.svg").size(10).text_color(t.chrome)))
      .when(skipped, (el) => el.child(div().w(8).h(2).rounded(1).bg(t.dim)));
    return h_flex().id(`item-${item.id}`).flex_none().gap(8).items_start().px(10).py(8).rounded(8)
      .bg(t.background + "b3").border(1).border_color(t.border)
      .on_hover((h, cx) => {
        const was = this.hoveredItem;
        this.hoveredItem = h ? item.id : (was === item.id ? null : was);
        if (was !== this.hoveredItem) cx.notify();
      })
      .child(tick)
      .when(label !== "", (el) => el.child(h_flex().h(18).px(6).flex_none().items_center().rounded(4)
        .bg(t.raised).border(1).border_color(t.border).text_size(11).text_color(t.muted).child(label)))
      .child(v_flex().flex_1().min_w(0).gap(2)
        .child(div().min_w(0).whitespace_normal().text_size(13).line_height("18px")
          .text_color(done || skipped ? t.muted : t.foreground).child(item.text))
        .when(status !== "", (el) => el.child(div().min_w(0).whitespace_normal().text_size(11.5).line_height("16px")
          .text_color(t.dim).child(status))))
      .when(hovered, (el) => el.child(
        h_flex().id(`item-menu-${item.id}`).size(18).flex_none().items_center().justify_center().rounded(4).cursor_pointer()
          .text_color(t.dim).hover((st) => st.bg(t.hover).text_color(t.foreground))
          .on_click((_e, cx) => { cx.stop_propagation(); this.itemMenu(item, cx); })
          .child(svg("mods/hd-kanban/more.svg").size(14))));
  }

  eventRow(t, event) {
    const { who, what } = historyRow(event);
    return h_flex().id(`card-event-${event.id}`).flex_none().gap(8).items_start().text_size(12)
      .child(div().w(34).flex_none().text_color(t.dim).child(ago(event.created_at)))
      .child(h_flex().flex_1().min_w(0).gap(6).items_start().flex_wrap()
        .when(who !== "", (el) => el.child(div().flex_none().font_medium().text_color(t.foreground).child(who)))
        .child(div().min_w(0).whitespace_normal().text_color(t.muted).child(what)));
  }

  render(cx) {
    if (this.machine !== selectedMachine()) {
      // The same card id can exist on both machines, so the dialog closes.
      this.machine = selectedMachine();
      this.closed = true;
      closeOverlay(props().overlay);
      return div();
    }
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
    const description = card.description ?? "";
    main.push(h_flex().flex_none().gap(8).items_center()
      .child(this.label(t, "Description"))
      .when(!this.editingDesc, (el) => el.child(div().text_size(11).text_color(t.dim).child("Double-click to edit"))));
    if (this.editingDesc) {
      main.push(field(this.descFocused)(Textarea.new(this.description).flex_none().w_full().h(320).px(12).py(10).text_size(13)));
    } else {
      main.push(field(false)(v_flex().id("card-description").flex_none().w_full().min_h(200).px(12).py(10))
        .on_mouse_down("left", (e, cx) => { if (e.click_count === 2) this.editDescription(cx); })
        .child(description.trim()
          ? this.markdown(t, "card-description-md", description)
          : div().text_size(13).text_color(t.dim).child("No description yet.")));
    }
    if (this.editingDesc || this.isDirty()) {
      main.push(h_flex().flex_none().gap(8).justify_end()
        .when(this.editingDesc, (el) => el.child(button(t, "card-cancel-edit", "Cancel", (cx) => this.cancelDescription(cx))))
        .when(this.isDirty(), (el) => el.child(button(t, "card-save", "Save", (cx) => this.save(cx), "primary"))));
    }
    if (this.conflict) {
      main.push(h_flex().flex_none().gap(8).items_center().flex_wrap()
        .child(div().text_size(12).text_color(t.blocked).child("This card changed while you were editing."))
        .child(button(t, "card-reload", "Reload", (cx) => this.reloadCard(cx)))
        .child(button(t, "card-keep-editing", "Keep editing", (cx) => { this.conflict = false; cx.notify(); })));
    }

    // A server from before checklists sends no items, and has no route to add one.
    const items = card.items ?? [];
    if (Array.isArray(card.items)) main.push(v_flex().id("card-checklist").flex_none().pt(8).gap(8)
      .child(this.label(t, "Checklist", items.length ? countText(items) : undefined))
      .children(items.map((item) => this.itemRow(t, item, cx)))
      .child(h_flex().flex_none().gap(8).items_center()
        .child(field(this.itemFocused)(Input.new(this.item).flex_1().min_w(0).h(32).px(10).items_center()))
        .child(h_flex().flex_none().gap(4).children(KIND_CHOICES.map(({ value, label }) => {
          const on = this.itemKind === value;
          return h_flex().id(`item-kind-${value}`).h(24).px(8).flex_none().items_center().rounded(6).cursor_pointer()
            .text_size(11.5).border(1).border_color(on ? t.accent + "80" : t.border)
            .bg(on ? t.accent + "26" : t.background).text_color(on ? t.foreground : t.muted)
            .hover((st) => st.text_color(t.foreground))
            .on_click((_e, cx) => { cx.stop_propagation(); this.itemKind = value; cx.notify(); })
            .child(label);
        })))));

    const notes = card.notes ?? [];
    main.push(v_flex().flex_none().pt(8).gap(10)
      .child(this.label(t, "Notes", notes.length || undefined))
      .children(notes.map((note) => this.noteRow(t, note, cx)))
      .child(h_flex().flex_none().gap(8).items_end()
        .child(field(this.noteFocused)(Textarea.new(this.note).flex_1().min_w(0).h(72).px(12).py(10).text_size(13)))
        .child(button(t, "card-add-note", "Add note", (cx) => this.submitNote(cx)))));

    const events = card.events ?? [];
    if (events.length) {
      main.push(v_flex().id("card-history").flex_none().pt(8).gap(6)
        .child(this.label(t, "History"))
        .children(events.map((event) => this.eventRow(t, event))));
    }

    const message = this.error || this.loadError;
    if (message) main.push(div().flex_none().text_size(12).text_color(t.blocked).child(message));

    // ---- right: what you do with it
    const side = [];
    if (!card.archived) {
      side.push(v_flex().flex_none().gap(6).child(this.label(t, "Priority")).child(this.prioritySection(t, card)));
      side.push(v_flex().flex_none().gap(6).child(this.label(t, "Column")).child(this.columnList(t, card)));
    }
    // An older server has no features, and then the section stays away.
    if (Array.isArray(this.board?.features)) side.push(this.featureSection(t, card));
    const ways = card.archived ? LINKS.filter((way) => (card.links ?? []).some((l) => way.mine(l, card.id))) : LINKS;
    if (ways.length) {
      side.push(v_flex().flex_none().gap(8)
        .children(ways.map((way) => this.linkSection(t, card, way)))
        .when(this.linkError !== "", (el) => el.child(div().text_size(12).text_color(t.blocked).child(this.linkError))));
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
      .child(v_flex().id("card-side").w(248).flex_none().min_h(0).p(16).gap(20)
        .bg(t.chrome + "80").border_l(1).border_color(t.border).overflow_y_scrollbar().children(side)));
    return shell;
  }
}

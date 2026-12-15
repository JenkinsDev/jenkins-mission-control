// The kanban board: project pills, columns of cards, inline add/rename fields,
// floating menus and confirms (hd-pop), and dragging: a card by its body, a
// column by its header, each with a drop line.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex, InputState } from "gpui-base";
import { checking, theme, terminals, agents, openOverlay, pickFolder } from "herdr";
import {
  listProjects, getBoard, createProject, updateProject, deleteProject, getChanges,
  createColumn, updateColumn, deleteColumn, createCard, moveCard, updateCard, deleteCard,
} from "./api.js";
import { ensureServer } from "./start.js";
import { button, mark, inputField } from "./ui.js";
import { renderArchived } from "./archived.js";
import { openMenu, deliverPick } from "./menu.js";

const wait = (cx, ms) => new Promise((resolve) => cx.timer.after(ms, () => resolve()));
const plus = () => svg("mods/workspace-chrome/plus.svg").size(14);
const more = () => svg("mods/hd-kanban/more.svg").size(18);
const dropLine = (t) => div().w_full().h(2).flex_none().rounded(1).bg(t.accent);

const cardSummary = (c) => ({
  id: c.id,
  column_id: c.column_id,
  position: c.position,
  title: c.title,
  agent: c.agent,
  rev: c.rev,
  notes: Array.isArray(c.notes) ? c.notes.length : (c.notes ?? 0),
  archived: Boolean(c.archived),
  updated_at: c.updated_at,
  has_description: c.description !== undefined ? Boolean(c.description) : Boolean(c.has_description),
});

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

export class Board {
  constructor(cx) {
    this.projects = [];
    this.archivedProjects = [];
    this.showArchived = false;
    this.board = null;
    this.rev = 0;
    this.offline = false;
    this.error = "";
    this.loaded = false;
    this.projectId = localStorage.getItem("kanban.project") || null;
    this.inline = null; // { kind, id }
    this.addingCard = null; // column id
    this.press = null;
    this.drag = null;
    this.suppressClick = false;
    this.seq = 0; // bumps when the shown project changes
    this.nameBusy = false;
    this.cardBusy = false;
    this.nameFocused = false;
    this.cardFocused = false;
    this.handle = cx.focus_handle();

    this.nameState = InputState.new({ placeholder: "Name" });
    this.nameState.on("focus", (_e, cx) => { this.nameFocused = true; cx.notify(); });
    this.nameState.on("blur", (_e, cx) => { this.nameFocused = false; cx.notify(); });
    this.nameState.on("submit", (_e, cx) => this.submitName(cx));

    this.cardState = InputState.new({ placeholder: "Card title" });
    this.cardState.on("focus", (_e, cx) => { this.cardFocused = true; cx.notify(); });
    this.cardState.on("blur", (_e, cx) => { this.cardFocused = false; cx.notify(); });
    this.cardState.on("submit", (_e, cx) => this.submitCard(cx));

    if (checking()) return;
    cx.spawn(async (cx) => this.loop(cx));
  }

  async loop(cx) {
    await ensureServer(cx);
    let sync = true;
    for (;;) {
      try {
        if (sync) {
          await this.reload();
          sync = false;
          cx.notify();
        }
        const { rev } = await getChanges(this.rev);
        if (rev !== this.rev) {
          await this.reload();
          cx.notify();
        }
      } catch (e) {
        if (e?.code === "offline") {
          this.offline = true;
          sync = true;
          cx.notify();
          await wait(cx, 5000);
        } else {
          this.error = e?.message ?? String(e);
          this.loaded = true;
          sync = true;
          cx.notify();
          await wait(cx, 5000);
        }
      }
    }
  }

  async reload() {
    const list = await listProjects();
    const allProjects = list.projects ?? [];
    const projects = allProjects.filter((p) => !p.archived);
    let rev = list.rev ?? this.rev;
    this.projects = projects;
    this.archivedProjects = allProjects.filter((p) => p.archived);
    this.loaded = true;
    this.offline = false;
    const wanted = this.projectId && projects.some((p) => p.id === this.projectId)
      ? this.projectId : (projects[0]?.id ?? null);
    if (!wanted) {
      this.projectId = null;
      this.board = null;
      localStorage.removeItem("kanban.project");
      if (typeof rev === "number") this.rev = rev;
      return;
    }
    const seq = this.seq;
    const board = await getBoard(wanted);
    if (seq !== this.seq) return;
    this.projectId = wanted;
    localStorage.setItem("kanban.project", wanted);
    this.board = board;
    if (typeof board.rev === "number") rev = board.rev;
    if (typeof rev === "number") this.rev = rev;
  }

  fail(e, cx) {
    if (e?.code === "offline") this.offline = true;
    else this.error = e?.message ?? String(e);
    cx.notify();
  }

  runAction(cx, fn, apply) {
    cx.spawn(async (cx) => {
      try {
        const res = await fn();
        this.error = "";
        this.offline = false;
        apply?.(res, cx);
      } catch (e) {
        this.fail(e, cx);
        return;
      }
      cx.notify();
    });
  }

  selectProject(id, cx) {
    if (!id || this.projectId === id) return;
    this.projectId = id;
    localStorage.setItem("kanban.project", id);
    this.seq++;
    this.board = null;
    this.inline = null;
    this.addingCard = null;
    this.press = null;
    this.drag = null;
    cx.notify();
    const seq = this.seq;
    cx.spawn(async (cx) => {
      try {
        const board = await getBoard(id);
        if (seq !== this.seq || this.projectId !== id) return;
        this.board = board;
        if (typeof board.rev === "number") this.rev = Math.max(this.rev, board.rev);
        this.error = "";
        this.offline = false;
        this.loaded = true;
      } catch (e) {
        if (e?.code === "offline") this.offline = true;
        else this.error = e?.message ?? String(e);
      }
      cx.notify();
    });
  }

  afterProjectGone(id, cx, archivedEntry = null) {
    this.projects = this.projects.filter((p) => p.id !== id);
    if (archivedEntry) {
      this.archivedProjects = [...this.archivedProjects.filter((p) => p.id !== id), archivedEntry]
        .sort((a, b) => a.name.localeCompare(b.name));
    } else {
      this.archivedProjects = this.archivedProjects.filter((p) => p.id !== id);
    }
    if (this.projectId === id) {
      this.projectId = null;
      this.board = null;
      this.seq++;
      const next = this.projects[0]?.id ?? null;
      if (next) this.selectProject(next, cx);
      else {
        localStorage.removeItem("kanban.project");
        cx.notify();
      }
    } else {
      cx.notify();
    }
  }

  startServer(cx) {
    cx.spawn(async (cx) => {
      const ok = await ensureServer(cx);
      if (!ok) return;
      try {
        await this.reload();
        this.error = "";
      } catch (e) {
        if (e?.code === "offline") this.offline = true;
        else this.error = e?.message ?? String(e);
      }
      cx.notify();
    });
  }

  // ---- inline name fields (new/rename project, new/rename column) ----

  openInline(kind, id, value, cx) {
    this.inline = { kind, id };
    this.nameState.set_value(value ?? "");
    cx.notify();
    const inline = this.inline;
    cx.timer.after(50, () => { if (this.inline === inline) this.nameState.focus(); });
  }

  closeInline(cx) {
    this.inline = null;
    this.nameState.blur();
    this.handle.focus();
    cx.notify();
  }

  submitName(cx) {
    const inline = this.inline;
    if (!inline || this.nameBusy) return;
    const value = (this.nameState.value() ?? "").trim();
    if (!value) { this.closeInline(cx); return; }
    this.nameBusy = true;
    if (inline.kind === "project-new") {
      cx.spawn(async (cx) => {
        try {
          const board = await createProject(value);
          this.error = "";
          this.offline = false;
          this.projects = [...this.projects, { ...board.project, cards: 0 }]
            .sort((a, b) => a.name.localeCompare(b.name));
          this.projectId = board.project.id;
          localStorage.setItem("kanban.project", board.project.id);
          this.seq++;
          this.board = board;
          if (typeof board.rev === "number") this.rev = Math.max(this.rev, board.rev);
          this.loaded = true;
          this.nameBusy = false;
          this.closeInline(cx);
        } catch (e) {
          this.nameBusy = false;
          this.fail(e, cx);
        }
      });
      return;
    }
    cx.spawn(async (cx) => {
      try {
        if (inline.kind === "project-rename") {
          const project = await updateProject(inline.id, { name: value });
          this.applyProject(project);
        } else if (inline.kind === "column-rename") {
          const col = await updateColumn(inline.id, { name: value });
          const existing = this.board?.columns.find((c) => c.id === col.id);
          if (existing) existing.name = col.name;
        } else if (inline.kind === "column-new") {
          const projectId = this.projectId;
          const col = await createColumn(projectId, value);
          if (this.board && this.projectId === projectId) {
            const cols = this.board.columns;
            cols.push({ ...col, cards: [], position: col.position ?? cols.length });
            cols.forEach((c, i) => { c.position = i; });
          }
        }
        this.error = "";
        this.offline = false;
        this.nameBusy = false;
        this.closeInline(cx);
      } catch (e) {
        this.nameBusy = false;
        this.fail(e, cx);
      }
    });
  }

  applyProject(project) {
    const existing = this.projects.find((p) => p.id === project.id);
    if (existing) Object.assign(existing, project);
    if (this.board?.project?.id === project.id) Object.assign(this.board.project, project);
  }

  openCard(cardId) {
    openOverlay({ mod: "hd-kanban", kind: "dialog", modal: true, width: 640, height: 0.8,
      props: { view: "card", card: cardId } });
  }

  restoreCard(cardId, cx) {
    const projectId = this.projectId;
    this.runAction(cx, () => updateCard(cardId, { archived: false }), (card) => {
      if (!this.board || this.projectId !== projectId) return;
      const archived = this.board.archived ?? [];
      const index = archived.findIndex((c) => c.id === card.id);
      if (index >= 0) archived.splice(index, 1);
      this.board.archived = archived;
      const summary = cardSummary(card);
      const col = this.board.columns.find((c) => c.id === card.column_id);
      if (col) {
        col.cards.push(summary);
        col.cards.sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
        col.cards.forEach((c, i) => { c.position = i; });
      }
      const project = this.projects.find((p) => p.id === projectId);
      if (project && typeof project.cards === "number") project.cards++;
    });
  }

  restoreProject(project, cx) {
    this.runAction(cx, () => updateProject(project.id, { archived: false }), (res, cx) => {
      const old = this.archivedProjects.find((p) => p.id === project.id) ?? project;
      this.archivedProjects = this.archivedProjects.filter((p) => p.id !== project.id);
      const restored = { ...old, ...res, archived: false };
      this.projects = [...this.projects.filter((p) => p.id !== project.id), restored]
        .sort((a, b) => a.name.localeCompare(b.name));
      if (!this.projectId) this.selectProject(restored.id, cx);
    });
  }

  removeProject(project, cx) {
    this.runAction(cx, () => deleteProject(project.id), (_res, cx) => this.afterProjectGone(project.id, cx));
  }

  // ---- add card inline field ----

  openAddCard(columnId, cx) {
    if (this.addingCard === columnId) { this.cardState.focus(); return; }
    this.addingCard = columnId;
    this.cardState.set_value("");
    cx.notify();
    cx.timer.after(50, () => { if (this.addingCard === columnId) this.cardState.focus(); });
  }

  closeAddCard(cx) {
    this.addingCard = null;
    this.cardState.blur();
    this.handle.focus();
    cx.notify();
  }

  submitCard(cx) {
    const columnId = this.addingCard;
    if (!columnId || this.cardBusy) return;
    const raw = this.cardState.value() ?? "";
    if (!raw.trim()) return;
    const title = raw.trim();
    this.cardBusy = true;
    this.cardState.set_value("");
    cx.notify();
    const projectId = this.projectId;
    cx.spawn(async (cx) => {
      try {
        const card = await createCard(columnId, title);
        if (this.board && this.projectId === projectId) {
          const col = this.board.columns.find((c) => c.id === columnId);
          if (col) {
            col.cards.push(cardSummary(card));
            col.cards.forEach((c, i) => { c.position = i; });
          }
          const project = this.projects.find((p) => p.id === projectId);
          if (project && typeof project.cards === "number") project.cards++;
        }
        this.error = "";
        this.offline = false;
      } catch (e) {
        if (!this.cardState.value()) this.cardState.set_value(title);
        this.fail(e, cx);
      }
      this.cardBusy = false;
      cx.notify();
      if (this.addingCard === columnId) this.cardState.focus();
    });
  }

  // ---- column actions ----

  moveColumn(col, delta, cx) {
    const index = (this.board?.columns ?? []).findIndex((c) => c.id === col.id);
    if (index >= 0) this.moveColumnTo(col, index + delta, cx);
  }

  // Asks the server for the move, then puts the column where the server says.
  moveColumnTo(col, target, cx) {
    const cols = this.board?.columns ?? [];
    const index = cols.findIndex((c) => c.id === col.id);
    if (index < 0 || target < 0 || target >= cols.length || target === index) return;
    this.runAction(cx, () => updateColumn(col.id, { position: target }), (res) => {
      const current = this.board?.columns;
      if (!current) return;
      const from = current.findIndex((c) => c.id === col.id);
      if (from < 0) return;
      const [moved] = current.splice(from, 1);
      moved.name = res.name ?? moved.name;
      const at = Math.max(0, Math.min(res.position ?? target, current.length));
      moved.position = at;
      current.splice(at, 0, moved);
      current.forEach((c, i) => { c.position = i; });
    });
  }

  applyColumnDelete(columnId, targetId) {
    const cols = this.board?.columns;
    if (!cols) return;
    const index = cols.findIndex((c) => c.id === columnId);
    if (index < 0) return;
    const col = cols[index];
    if (targetId != null) {
      const target = cols.find((c) => c.id === targetId);
      if (target) {
        for (const card of col.cards) {
          card.column_id = target.id;
          target.cards.push(card);
        }
        target.cards.forEach((c, i) => { c.position = i; });
        for (const card of this.board.archived ?? []) {
          if (card.column_id === columnId) card.column_id = target.id;
        }
      }
    }
    cols.splice(index, 1);
    cols.forEach((c, i) => { c.position = i; });
  }

  // ---- drag (a card by its body, a column by its header) ----

  cardDown(card, col, index, e) {
    this.suppressClick = false;
    this.press = { kind: "card", id: card.id, columnId: col.id, index, x: e.position.x, y: e.position.y, active: false };
  }

  columnDown(col, index, e) {
    this.press = { kind: "column", id: col.id, index, x: e.position.x, y: e.position.y, active: false };
  }

  // The dragged column lands before the column under the pointer's left half,
  // and after the one under its right half.
  columnHover(index, e, cx) {
    const drag = this.drag;
    if (drag?.kind !== "column") return;
    const half = (e.bounds?.width ?? 300) / 2;
    const over = index + (e.local_position.x > half ? 1 : 0);
    if (drag.overIndex === over) return;
    drag.overIndex = over;
    cx.notify();
  }

  setDrop(columnId, index, cx) {
    const drag = this.drag;
    if (drag?.kind !== "card") return;
    if (drag.overColumn === columnId && drag.overIndex === index) return;
    drag.overColumn = columnId;
    drag.overIndex = index;
    cx.notify();
  }

  cardHover(col, index, e, cx) {
    if (this.drag?.kind !== "card") return;
    const half = (e.bounds?.height ?? 40) / 2;
    this.setDrop(col.id, index + (e.local_position.y > half ? 1 : 0), cx);
  }

  dropAtEnd(col, cx) {
    this.setDrop(col.id, col.cards.length, cx);
  }

  windowMove(e, cx) {
    if (!this.press) return;
    if (e.pressed_button !== "left") {
      this.press = null;
      this.drag = null;
      cx.notify();
      return;
    }
    if (!this.press.active) {
      const dx = e.position.x - this.press.x;
      const dy = e.position.y - this.press.y;
      if (dx * dx + dy * dy >= 16) {
        this.press.active = true;
        if (this.press.kind === "column") {
          this.drag = { kind: "column", id: this.press.id, fromIndex: this.press.index, overIndex: this.press.index };
          cx.notify();
          return;
        }
        this.drag = {
          kind: "card",
          id: this.press.id,
          fromColumn: this.press.columnId,
          fromIndex: this.press.index,
          overColumn: this.press.columnId,
          overIndex: this.press.index,
        };
        cx.notify();
      }
    }
  }

  windowUp(_e, cx) {
    const press = this.press;
    const drag = this.drag;
    this.press = null;
    this.drag = null;
    if (!press || !drag) return;
    if (drag.kind === "column") {
      cx.notify();
      const col = this.board?.columns.find((c) => c.id === drag.id);
      const target = drag.overIndex > drag.fromIndex ? drag.overIndex - 1 : drag.overIndex;
      if (col) this.moveColumnTo(col, target, cx);
      return;
    }
    this.suppressClick = true;
    if (!this.board || !drag.overColumn) { cx.notify(); return; }
    const target = this.board.columns.find((c) => c.id === drag.overColumn);
    if (!target) { cx.notify(); return; }
    let position = drag.overIndex;
    if (target.id === drag.fromColumn && position > drag.fromIndex) position--;
    if (target.id === drag.fromColumn && position === drag.fromIndex) { cx.notify(); return; }
    const max = target.id === drag.fromColumn ? target.cards.length - 1 : target.cards.length;
    position = Math.max(0, Math.min(position, max));
    this.commitMove(drag.id, target.id, position, cx);
  }

  // Moves the card on the local board at once, then on the server. A refused
  // move reloads the board.
  commitMove(cardId, columnId, position, cx) {
    const moved = this.applyMove(cardId, columnId, position);
    cx.notify();
    if (!moved) return;
    const projectId = this.projectId;
    cx.spawn(async (cx) => {
      try {
        const card = await moveCard(cardId, columnId, position);
        if (this.board && this.projectId === projectId) {
          for (const col of this.board.columns) {
            const existing = col.cards.find((c) => c.id === card.id);
            if (existing) { Object.assign(existing, cardSummary(card)); break; }
          }
        }
        this.error = "";
        this.offline = false;
      } catch (e) {
        this.fail(e, cx);
        if (e?.code !== "offline") {
          try {
            const board = await getBoard(projectId);
            if (this.projectId === projectId) {
              this.board = board;
              if (typeof board.rev === "number") this.rev = Math.max(this.rev, board.rev);
            }
          } catch (err) {
            if (err?.code === "offline") this.offline = true;
          }
        }
      }
      cx.notify();
    });
  }

  // Takes a card off the local board; the next reload brings the server's view.
  dropCard(cardId) {
    for (const col of this.board?.columns ?? []) {
      const index = col.cards.findIndex((c) => c.id === cardId);
      if (index < 0) continue;
      col.cards.splice(index, 1);
      col.cards.forEach((c, i) => { c.position = i; });
      return;
    }
  }

  applyMove(cardId, toColumnId, position) {
    if (!this.board) return null;
    const cols = this.board.columns;
    const fromCol = cols.find((c) => c.cards.some((x) => x.id === cardId));
    if (!fromCol) return null;
    const fromIndex = fromCol.cards.findIndex((x) => x.id === cardId);
    const [card] = fromCol.cards.splice(fromIndex, 1);
    const toCol = cols.find((c) => c.id === toColumnId) ?? fromCol;
    const at = Math.max(0, Math.min(position, toCol.cards.length));
    card.column_id = toCol.id;
    toCol.cards.splice(at, 0, card);
    fromCol.cards.forEach((c, i) => { c.position = i; });
    if (toCol !== fromCol) toCol.cards.forEach((c, i) => { c.position = i; });
    return { card, toCol, at };
  }

  // ---- keyboard (Esc closes the top inline thing) ----

  key(e, cx) {
    if (e.key !== "escape") return;
    if (this.inline) { cx.stop_propagation(); this.closeInline(cx); }
    else if (this.addingCard !== null) { cx.stop_propagation(); this.closeAddCard(cx); }
  }

  // ---- rendering ----

  projectRow(t, cx) {
    const projects = this.projects;
    const shown = projects.find((p) => p.id === this.projectId) ?? this.board?.project ?? null;
    const renamingId = this.inline?.kind === "project-rename" ? this.inline.id : null;
    const newOpen = this.inline?.kind === "project-new";

    const items = projects.map((p) => {
      if (renamingId === p.id) {
        return h_flex().id(`project-edit-${p.id}`).flex_none()
          .child(inputField(t, this.nameState, this.nameFocused).w(180));
      }
      const on = p.id === this.projectId;
      return h_flex().id(`project-${p.id}`).h(28).px(12).flex_none().items_center().rounded(6).cursor_pointer()
        .text_size(12).text_color(on ? t.foreground : t.muted)
        .when(on, (el) => el.bg(t.hover))
        .when(!on, (el) => el.hover((s) => s.text_color(t.foreground)))
        .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); this.projectMenu(p.id, cx); })
        .on_click((e, cx) => {
          cx.stop_propagation();
          if (e.modifiers?.alt) this.projectMenu(p.id, cx);
          else this.selectProject(p.id, cx);
        })
        .child(p.name);
    });
    if (newOpen) {
      items.push(h_flex().id("project-new-edit").flex_none()
        .child(inputField(t, this.nameState, this.nameFocused).w(180)));
    } else {
      items.push(button(t, "project-new", "New project", (cx) => this.openInline("project-new", null, "", cx)));
    }

    const archivedCards = this.board?.archived?.length ?? 0;
    const archivedCount = archivedCards + this.archivedProjects.length;
    const right = [];
    if (archivedCards > 0 || this.archivedProjects.length > 0) {
      right.push(button(t, "archived-toggle",
        h_flex().gap(6).items_center().child("Archived").child(div().text_size(11).text_color(t.dim).child(String(archivedCount))),
        (cx) => {
          this.showArchived = !this.showArchived;
          cx.notify();
        }, "text"));
    }
    if (shown) {
      right.push(button(t, "project-menu", more(), (cx) => this.projectMenu(shown.id, cx), "ghost"));
    }

    return h_flex().id("project-row").h(48).flex_none().px(24).gap(8).items_center()
      .child(h_flex().flex_1().min_w(0).gap(8).items_center().overflow_x_scrollbar().children(items))
      .when(right.length > 0, (el) => el.child(h_flex().flex_none().gap(8).items_center().children(right)));
  }

  setProjectFolder(project, cx) {
    cx.notify();
    cx.spawn(async (cx) => {
      let folder;
      try {
        folder = await pickFolder();
      } catch (e) {
        this.fail(e, cx);
        return;
      }
      if (!folder) return;
      try {
        const updated = await updateProject(project.id, { folder });
        this.applyProject(updated);
        this.error = "";
        this.offline = false;
      } catch (e) {
        this.fail(e, cx);
        return;
      }
      cx.notify();
    });
  }

  // A column is a well with a header bar. The header is the handle that drags
  // the column; the well holds the cards.
  renderColumn(t, col, index, cx) {
    const renaming = this.inline?.kind === "column-rename" && this.inline.id === col.id;
    const adding = this.addingCard === col.id;
    const drag = this.drag;
    const cardDrag = drag?.kind === "card" ? drag : null;
    const columnDrag = drag?.kind === "column" ? drag : null;
    const last = index === (this.board?.columns.length ?? 0) - 1;

    const header = h_flex().id(`column-header-${col.id}`).h(42).flex_none().pl(12).pr(6).gap(8).items_center()
      .bg(t.surface).border_b(1).border_color(t.border)
      .when(!renaming, (el) => el.cursor_grab()
        .on_mouse_down("left", (e, _cx) => { if (!e.modifiers?.alt) this.columnDown(col, index, e); }))
      .on_mouse_move((_e, cx) => this.setDrop(col.id, 0, cx))
      .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); this.columnMenu(col.id, cx); })
      .on_click((e, cx) => { if (e.modifiers?.alt) this.columnMenu(col.id, cx); })
      .when(renaming, (el) => el.child(inputField(t, this.nameState, this.nameFocused).flex_1().min_w(0)))
      .when(!renaming, (el) => el
        .child(div().min_w(0).truncate().text_size(13).font_semibold().text_color(t.foreground).child(col.name))
        .child(h_flex().h(18).min_w(18).px(6).flex_none().items_center().justify_center().rounded(9)
          .bg(t.hover).text_size(11).text_color(t.muted).child(String(col.cards.length)))
        .child(div().flex_1()))
      .child(button(t, `column-add-${col.id}`, plus(), (cx) => this.openAddCard(col.id, cx), "ghost"))
      .child(button(t, `column-menu-${col.id}`, more(), (cx) => this.columnMenu(col.id, cx), "ghost"));

    const scrollChildren = [];
    col.cards.forEach((card, i) => {
      if (cardDrag && cardDrag.overColumn === col.id && cardDrag.overIndex === i) scrollChildren.push(dropLine(t));
      scrollChildren.push(this.renderCard(t, col, card, i, cx));
    });
    if (cardDrag && cardDrag.overColumn === col.id && cardDrag.overIndex === col.cards.length) scrollChildren.push(dropLine(t));

    if (adding) {
      scrollChildren.push(h_flex().id(`col-add-${col.id}`).flex_none()
        .on_mouse_move((_e, cx) => this.dropAtEnd(col, cx))
        .child(inputField(t, this.cardState, this.cardFocused).w_full()));
    } else {
      scrollChildren.push(h_flex().id(`col-add-${col.id}`).flex_none().items_center()
        .on_mouse_move((_e, cx) => this.dropAtEnd(col, cx))
        .child(button(t, `add-card-${col.id}`, "Add card",
          (cx) => this.openAddCard(col.id, cx), "text")));
    }
    scrollChildren.push(div().id(`col-end-${col.id}`).flex_1().min_h(24)
      .on_mouse_move((_e, cx) => this.dropAtEnd(col, cx)));

    // The drop line sits in the gap beside the column, so nothing shifts.
    const columnLine = (side) => div().absolute().top(0).bottom(0).w(2).rounded(1).bg(t.accent)
      .when(side === "left", (el) => el.left(-9)).when(side === "right", (el) => el.right(-9));

    return div().id(`column-${col.id}`).relative().w(300).h_full().min_h(0).flex_none()
      .on_mouse_move((e, cx) => this.columnHover(index, e, cx))
      .child(v_flex().size_full().min_h(0).rounded(10).overflow_hidden()
        .bg(t.chrome).border(1).border_color(t.border)
        .when(columnDrag?.id === col.id, (el) => el.opacity(0.5))
        .child(header)
        .child(v_flex().id(`column-cards-${col.id}`).w_full().flex_1().min_h(0).gap(8).p(8)
          .overflow_y_scrollbar().children(scrollChildren)))
      .when(columnDrag?.overIndex === index, (el) => el.child(columnLine("left")))
      .when(Boolean(columnDrag) && last && columnDrag.overIndex === index + 1, (el) => el.child(columnLine("right")));
  }

  renderCard(t, col, card, index, cx) {
    const self = this.drag?.kind === "card" && this.drag.id === card.id;
    const meta = [div().flex_none().child(card.id)];
    if (card.notes > 0) {
      meta.push(div().flex_none().child("·"));
      meta.push(div().flex_none().child(`${card.notes} ${card.notes === 1 ? "note" : "notes"}`));
    }
    if (card.agent) {
      meta.push(div().flex_none().child("·"));
      const term = liveTerminal(card.agent);
      if (term) {
        meta.push(h_flex().min_w(0).gap(4).items_center()
          .child(mark(t, statusOf(term, card.agent)))
          .child(div().min_w(0).truncate().child(term.name || card.agent)));
      } else {
        meta.push(div().flex_none().text_color(t.dim).child("agent ended"));
      }
    }
    return v_flex().id(`card-${card.id}`).w_full().flex_none().rounded(8).bg(t.surface).border(1).border_color(t.border).cursor_pointer()
      .when(self, (el) => el.opacity(0.5))
      .hover((s) => s.border_color(t.dim))
      .on_mouse_down("left", (e, _cx) => { if (!e.modifiers?.alt) this.cardDown(card, col, index, e); })
      .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); this.cardMenu(card.id, cx); })
      .on_mouse_move((e, cx) => this.cardHover(col, index, e, cx))
      .on_click((e, cx) => {
        cx.stop_propagation();
        if (this.suppressClick) { this.suppressClick = false; return; }
        if (e.modifiers?.alt) this.cardMenu(card.id, cx);
        else this.openCard(card.id);
      })
      .child(v_flex().px(12).py(10).gap(6)
        .child(div().text_size(13).text_color(t.foreground).line_height("18px")
          .whitespace_normal().max_h(54).overflow_hidden().child(card.title))
        .child(h_flex().min_w(0).gap(6).items_center().text_size(12).text_color(t.dim).children(meta)));
  }

  // ---- menus and confirms (hd-pop, floating at the pointer) ----
  // Each action looks its thing up again: the board may have changed while
  // the menu was open.

  projectMenu(id, cx) {
    const find = () => this.projects.find((p) => p.id === id);
    if (!find()) return;
    const on = (fn) => (cx) => { const project = find(); if (project) fn(project, cx); };
    openMenu(cx, {
      items: [
        { label: "Rename", run: on((project, cx) => this.openInline("project-rename", id, project.name, cx)) },
        { label: "Set folder", run: on((project, cx) => this.setProjectFolder(project, cx)) },
        { label: "Archive", run: on((project, cx) => this.archiveProject(project, cx)) },
        { label: "Delete", danger: true, separated: true, run: on((project, cx) => this.confirmProjectDelete(project, cx)) },
      ],
    });
  }

  archiveProject(project, cx) {
    this.runAction(cx, () => updateProject(project.id, { archived: true }), (res, cx) => {
      this.afterProjectGone(project.id, cx, { ...project, ...res, archived: true });
    });
  }

  // Also the Delete button of an archived project.
  confirmProjectDelete(project, cx) {
    const count = project.cards ?? 0;
    openMenu(cx, {
      title: `Delete ${project.name}?`,
      note: `Its ${count} ${count === 1 ? "card and its" : "cards and their"} notes are deleted too. This can't be undone.`,
      width: 260,
      items: [
        { label: "Delete", danger: true, run: (cx) => this.removeProject(project, cx) },
        { label: "Cancel", run: () => {} },
      ],
    });
  }

  columnMenu(id, cx) {
    const cols = this.board?.columns ?? [];
    const index = cols.findIndex((c) => c.id === id);
    if (index < 0) return;
    const on = (fn) => (cx) => { const col = this.board?.columns.find((c) => c.id === id); if (col) fn(col, cx); };
    const items = [{ label: "Rename", run: on((col, cx) => this.openInline("column-rename", id, col.name, cx)) }];
    if (index > 0) items.push({ label: "Move left", run: on((col, cx) => this.moveColumn(col, -1, cx)) });
    if (index < cols.length - 1) items.push({ label: "Move right", run: on((col, cx) => this.moveColumn(col, 1, cx)) });
    if (cols.length > 1) {
      items.push({ label: "Delete", danger: true, separated: true, run: on((col, cx) => this.confirmColumnDelete(col, cx)) });
    }
    openMenu(cx, { items });
  }

  // A column with cards asks where they go; the server refuses to drop them.
  confirmColumnDelete(col, cx) {
    const others = (this.board?.columns ?? []).filter((c) => c.id !== col.id);
    if (!others.length) return;
    const hasCards = col.cards.length > 0
      || (this.board?.archived ?? []).some((c) => c.column_id === col.id);
    if (!hasCards) {
      openMenu(cx, {
        title: `Delete ${col.name}?`,
        note: "This can't be undone.",
        width: 260,
        items: [
          {
            label: "Delete", danger: true,
            run: (cx) => this.runAction(cx, () => deleteColumn(col.id), () => this.applyColumnDelete(col.id, null)),
          },
          { label: "Cancel", run: () => {} },
        ],
      });
      return;
    }
    openMenu(cx, {
      title: `Delete ${col.name}?`,
      note: "Its cards move to the column you pick.",
      width: 260,
      items: [
        ...others.map((target) => ({
          label: `Move cards to ${target.name}`, danger: true,
          run: (cx) => this.runAction(cx, () => deleteColumn(col.id, target.id),
            () => this.applyColumnDelete(col.id, target.id)),
        })),
        { label: "Cancel", separated: true, run: () => {} },
      ],
    });
  }

  cardMenu(id, cx) {
    const columnOf = () => (this.board?.columns ?? []).find((c) => c.cards.some((x) => x.id === id));
    const col = columnOf();
    if (!col) return;
    const on = (fn) => (cx) => { if (columnOf()) fn(cx); };
    const others = this.board.columns.filter((c) => c.id !== col.id);
    openMenu(cx, {
      items: [
        { label: "Open", run: on(() => this.openCard(id)) },
        ...others.map((target) => ({
          label: `Move to ${target.name}`,
          run: on((cx) => {
            const to = this.board.columns.find((c) => c.id === target.id);
            if (to) this.commitMove(id, to.id, to.cards.length, cx);
          }),
        })),
        {
          label: "Archive", separated: true,
          run: on((cx) => this.runAction(cx, () => updateCard(id, { archived: true }), () => this.dropCard(id))),
        },
        { label: "Delete", danger: true, run: on((cx) => this.confirmCardDelete(id, cx)) },
      ],
    });
  }

  confirmCardDelete(id, cx) {
    openMenu(cx, {
      title: `Delete ${id}?`,
      note: "Its notes are deleted too. This can't be undone.",
      width: 260,
      items: [
        { label: "Delete", danger: true, run: (cx) => this.runAction(cx, () => deleteCard(id), () => this.dropCard(id)) },
        { label: "Cancel", run: () => {} },
      ],
    });
  }

  renderAddColumn(t, cx) {
    if (this.inline?.kind === "column-new") {
      return h_flex().id("add-column").w(300).h(42).flex_none().items_center()
        .child(inputField(t, this.nameState, this.nameFocused).w_full());
    }
    return h_flex().id("add-column").w(160).h(42).flex_none().gap(6).items_center().justify_center()
      .rounded(10).border(1).border_color(t.border).cursor_pointer().text_size(12).text_color(t.dim)
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_click((_e, cx) => { cx.stop_propagation(); this.openInline("column-new", null, "", cx); })
      .child(plus())
      .child("Add column");
  }

  offlineView(t, cx) {
    return v_flex().flex_1().items_center().justify_center().gap(8).text_size(13).text_color(t.dim)
      .child(div().text_size(13).text_color(t.muted).child("The kanban server isn't running"))
      .child(button(t, "kanban-start", "Start", (cx) => this.startServer(cx), "primary"))
      .child(div().text_size(12).text_color(t.dim).child("node ~/.local/share/jenkins-mission-control/extras/kanban/server.mjs"));
  }

  emptyView(t, cx) {
    return v_flex().flex_1().pt(48).items_center().gap(8).text_size(13).text_color(t.dim)
      .child(div().text_color(t.muted).child("No projects yet"))
      .child(button(t, "empty-new-project", "New project",
        (cx) => this.openInline("project-new", null, "", cx)));
  }

  boardView(t, cx) {
    if (!this.projects.length) return this.emptyView(t, cx);
    if (!this.board) return div().flex_1();
    return h_flex().id("board").w_full().flex_1().min_h(0).items_stretch().gap(16)
      .px(24).pt(16).pb(20).overflow_x_scrollbar()
      .children(this.board.columns.map((col, i) => this.renderColumn(t, col, i, cx)))
      .child(this.renderAddColumn(t, cx));
  }

  render(cx) {
    deliverPick();
    const t = theme();
    const shell = v_flex().id("kanban").size_full().min_h(0).bg(t.background)
      .track_focus(this.handle)
      .on_key_down((e, cx) => this.key(e, cx))
      .on_window_mouse_move((e, cx) => this.windowMove(e, cx))
      .on_window_mouse_up("left", (e, cx) => this.windowUp(e, cx));
    if (this.offline) return shell.child(this.offlineView(t, cx));
    if (!this.loaded) return shell;
    const archivedCards = this.board?.archived?.length ?? 0;
    if (this.showArchived && archivedCards + this.archivedProjects.length === 0) this.showArchived = false;

    const parts = [this.projectRow(t, cx)];
    if (this.error) {
      parts.push(div().flex_none().px(24).pb(6).text_size(12).text_color(t.blocked).child(this.error));
    }
    parts.push(this.showArchived ? renderArchived(this, t, cx) : this.boardView(t, cx));
    return shell.children(parts);
  }
}

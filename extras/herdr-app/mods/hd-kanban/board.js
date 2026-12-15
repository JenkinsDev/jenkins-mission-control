// The kanban board: project pills, columns of cards, inline add/rename fields,
// inline menus and confirms, and card dragging with a drop line.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex, InputState } from "gpui-base";
import { checking, theme, terminals, agents, openOverlay, pickFolder } from "herdr";
import {
  listProjects, getBoard, createProject, updateProject, deleteProject, getChanges,
  createColumn, updateColumn, deleteColumn, createCard, moveCard, updateCard,
} from "./api.js";
import { ensureServer } from "./start.js";
import { button, mark, inputField, confirmBox } from "./ui.js";
import { renderArchived, projectDeleteConfirm } from "./archived.js";

const wait = (cx, ms) => new Promise((resolve) => cx.timer.after(ms, () => resolve()));
const plus = () => svg("mods/workspace-chrome/plus.svg").size(14);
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
    this.menu = null; // { kind: "project" } | { kind: "column", id }
    this.inline = null; // { kind, id }
    this.addingCard = null; // column id
    this.confirm = null; // { kind: "project" | "column" | "column-target", id }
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
    this.menu = null;
    this.inline = null;
    this.addingCard = null;
    this.confirm = null;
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
    this.menu = null;
    this.confirm = null;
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
    this.menu = null;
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
    const cols = this.board?.columns ?? [];
    const index = cols.findIndex((c) => c.id === col.id);
    const target = index + delta;
    if (index < 0 || target < 0 || target >= cols.length) return;
    this.menu = null;
    cx.notify();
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

  // ---- drag ----

  cardDown(card, col, index, e) {
    this.suppressClick = false;
    this.press = { id: card.id, columnId: col.id, index, x: e.position.x, y: e.position.y, active: false };
  }

  setDrop(columnId, index, cx) {
    const drag = this.drag;
    if (!drag) return;
    if (drag.overColumn === columnId && drag.overIndex === index) return;
    drag.overColumn = columnId;
    drag.overIndex = index;
    cx.notify();
  }

  cardHover(col, index, e, cx) {
    if (!this.drag) return;
    const half = (e.bounds?.height ?? 40) / 2;
    this.setDrop(col.id, index + (e.local_position.y > half ? 1 : 0), cx);
  }

  dropAtEnd(col, cx) {
    if (this.drag) this.setDrop(col.id, col.cards.length, cx);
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
        this.drag = {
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
    this.suppressClick = true;
    if (!this.board || !drag.overColumn) { cx.notify(); return; }
    const target = this.board.columns.find((c) => c.id === drag.overColumn);
    if (!target) { cx.notify(); return; }
    let position = drag.overIndex;
    if (target.id === drag.fromColumn && position > drag.fromIndex) position--;
    if (target.id === drag.fromColumn && position === drag.fromIndex) { cx.notify(); return; }
    const max = target.id === drag.fromColumn ? target.cards.length - 1 : target.cards.length;
    position = Math.max(0, Math.min(position, max));
    const moved = this.applyMove(drag.id, target.id, position);
    if (!moved) { cx.notify(); return; }
    cx.notify();
    const projectId = this.projectId;
    cx.spawn(async (cx) => {
      try {
        const card = await moveCard(drag.id, target.id, position);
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
    else if (this.menu) { cx.stop_propagation(); this.menu = null; cx.notify(); }
    else if (this.confirm) { cx.stop_propagation(); this.confirm = null; cx.notify(); }
  }

  // ---- rendering ----

  menuItem(t, id, label, onClick, danger = false) {
    return h_flex().id(id).h(26).px(8).flex_none().items_center().rounded(6).cursor_pointer().text_size(12)
      .text_color(danger ? t.blocked : t.foreground)
      .hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => { cx.stop_propagation(); onClick(cx); })
      .child(label);
  }

  menuBox(t, items) {
    return h_flex().flex_none().child(v_flex().w(160).p(4).gap(2).rounded(8).bg(t.raised).border(1).border_color(t.border)
      .children(items));
  }

  projectRow(t, cx) {
    const projects = this.projects;
    const shown = projects.find((p) => p.id === this.projectId) ?? this.board?.project ?? null;
    const menuOpen = this.menu?.kind === "project";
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
        .on_click((_e, cx) => { cx.stop_propagation(); this.selectProject(p.id, cx); })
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
          this.menu = null;
          this.confirm = null;
          cx.notify();
        }, "text"));
    }
    if (shown) {
      right.push(button(t, "project-menu", "…", (cx) => {
        this.menu = menuOpen ? null : { kind: "project" };
        this.confirm = null;
        cx.notify();
      }, "ghost"));
    }

    return h_flex().id("project-row").h(48).flex_none().px(24).gap(8).items_center()
      .child(h_flex().flex_1().min_w(0).gap(8).items_center().overflow_x_scrollbar().children(items))
      .when(right.length > 0, (el) => el.child(h_flex().flex_none().gap(8).items_center().children(right)));
  }

  projectMenu(t, shown, cx) {
    return h_flex().flex_none().px(24).pb(8).justify_end().child(this.menuBox(t, [
      this.menuItem(t, "project-rename", "Rename", (cx) => this.openInline("project-rename", shown.id, shown.name, cx)),
      this.menuItem(t, "project-folder", "Set folder", (cx) => this.setProjectFolder(shown, cx)),
      this.menuItem(t, "project-archive", "Archive", (cx) => {
        this.menu = null;
        cx.notify();
        const old = this.projects.find((p) => p.id === shown.id);
        this.runAction(cx, () => updateProject(shown.id, { archived: true }), (res, cx) => {
          this.afterProjectGone(shown.id, cx, { ...(old ?? {}), ...res, archived: true });
        });
      }),
      this.menuItem(t, "project-delete", "Delete", (cx) => {
        this.menu = null;
        this.confirm = { kind: "project", id: shown.id };
        cx.notify();
      }, true),
    ]));
  }

  setProjectFolder(project, cx) {
    this.menu = null;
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

  projectConfirm(t, project, cx) {
    return h_flex().flex_none().px(24).pb(8).child(projectDeleteConfirm(t, project,
      (cx) => { this.confirm = null; cx.notify(); },
      (cx) => {
        this.confirm = null;
        cx.notify();
        this.removeProject(project, cx);
      }));
  }

  columnMenu(t, col, cx) {
    const cols = this.board?.columns ?? [];
    const index = cols.findIndex((c) => c.id === col.id);
    const items = [
      this.menuItem(t, `col-rename-${col.id}`, "Rename",
        (cx) => this.openInline("column-rename", col.id, col.name, cx)),
      h_flex().flex_none().when(index <= 0, (el) => el.opacity(0.4))
        .child(this.menuItem(t, `col-left-${col.id}`, "Move left", (cx) => this.moveColumn(col, -1, cx))),
      h_flex().flex_none().when(index >= cols.length - 1, (el) => el.opacity(0.4))
        .child(this.menuItem(t, `col-right-${col.id}`, "Move right", (cx) => this.moveColumn(col, 1, cx))),
    ];
    if (cols.length > 1) {
      items.push(this.menuItem(t, `col-delete-${col.id}`, "Delete", (cx) => {
        this.menu = null;
        const hasCards = col.cards.length > 0
          || (this.board?.archived ?? []).some((c) => c.column_id === col.id);
        this.confirm = hasCards ? { kind: "column-target", id: col.id } : { kind: "column", id: col.id };
        cx.notify();
      }, true));
    }
    return h_flex().flex_none().px(4).pb(4).justify_end().child(this.menuBox(t, items));
  }

  columnConfirm(t, col, cx) {
    if (this.confirm.kind === "column-target") {
      const others = (this.board?.columns ?? []).filter((c) => c.id !== col.id);
      const actions = [
        ...others.map((target) => ({
          id: `col-del-to-${target.id}`,
          label: target.name,
          onClick: (cx) => {
            this.confirm = null;
            cx.notify();
            this.runAction(cx, () => deleteColumn(col.id, target.id),
              () => this.applyColumnDelete(col.id, target.id));
          },
        })),
        { id: `col-del-cancel-${col.id}`, label: "Cancel", onClick: (cx) => { this.confirm = null; cx.notify(); } },
      ];
      return v_flex().flex_none().px(4).pb(4).child(confirmBox(t, {
        title: `Delete ${col.name}?`,
        note: "Move its cards to:",
        actions,
      }));
    }
    return v_flex().flex_none().px(4).pb(4).child(confirmBox(t, {
      title: `Delete ${col.name}?`,
      note: "This can't be undone.",
      actions: [
        { id: `col-del-cancel-${col.id}`, label: "Cancel", onClick: (cx) => { this.confirm = null; cx.notify(); } },
        {
          id: `col-del-ok-${col.id}`, label: "Delete", kind: "danger",
          onClick: (cx) => {
            this.confirm = null;
            cx.notify();
            this.runAction(cx, () => deleteColumn(col.id), () => this.applyColumnDelete(col.id, null));
          },
        },
      ],
    }));
  }

  renderColumn(t, col, index, cx) {
    const cols = this.board?.columns ?? [];
    const menuOpen = this.menu?.kind === "column" && this.menu.id === col.id;
    const renaming = this.inline?.kind === "column-rename" && this.inline.id === col.id;
    const confirming = this.confirm
      && (this.confirm.kind === "column" || this.confirm.kind === "column-target")
      && this.confirm.id === col.id;
    const adding = this.addingCard === col.id;
    const drag = this.drag;

    const header = h_flex().id(`column-header-${col.id}`).h(36).flex_none().px(4).gap(8).items_center()
      .on_mouse_move((_e, cx) => { if (this.drag) this.setDrop(col.id, 0, cx); })
      .when(renaming, (el) => el.child(inputField(t, this.nameState, this.nameFocused).flex_1().min_w(0)))
      .when(!renaming, (el) => el.child(div().flex_none().text_size(13).font_semibold().text_color(t.muted).child(col.name)))
      .child(div().flex_none().text_size(12).text_color(t.dim).child(String(col.cards.length)))
      .child(div().flex_1())
      .child(button(t, `column-add-${col.id}`, plus(), (cx) => this.openAddCard(col.id, cx), "ghost"))
      .child(button(t, `column-menu-${col.id}`, "…", (cx) => {
        this.menu = menuOpen ? null : { kind: "column", id: col.id };
        this.confirm = null;
        cx.notify();
      }, "ghost"));

    const scrollChildren = [];
    col.cards.forEach((card, i) => {
      if (drag && drag.overColumn === col.id && drag.overIndex === i) scrollChildren.push(dropLine(t));
      scrollChildren.push(this.renderCard(t, col, card, i, cx));
    });
    if (drag && drag.overColumn === col.id && drag.overIndex === col.cards.length) scrollChildren.push(dropLine(t));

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

    return v_flex().id(`column-${col.id}`).w(300).h_full().min_h(0).flex_none().gap(0)
      .child(header)
      .when(menuOpen, (el) => el.child(this.columnMenu(t, col, cx)))
      .when(confirming, (el) => el.child(this.columnConfirm(t, col, cx)))
      .child(v_flex().id(`column-cards-${col.id}`).w_full().flex_1().min_h(0).gap(8).pb(12)
        .overflow_y_scrollbar().children(scrollChildren));
  }

  renderCard(t, col, card, index, cx) {
    const dragging = Boolean(this.drag);
    const self = dragging && this.drag.id === card.id;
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
      .on_mouse_down("left", (e, _cx) => this.cardDown(card, col, index, e))
      .on_mouse_move((e, cx) => this.cardHover(col, index, e, cx))
      .on_click((_e, cx) => {
        if (this.suppressClick) { this.suppressClick = false; return; }
        this.openCard(card.id);
        cx.stop_propagation();
      })
      .child(v_flex().px(12).py(10).gap(6)
        .child(div().text_size(13).text_color(t.foreground).line_height("18px")
          .whitespace_normal().max_h(54).overflow_hidden().child(card.title))
        .child(h_flex().min_w(0).gap(6).items_center().text_size(12).text_color(t.dim).children(meta)));
  }

  renderAddColumn(t, cx) {
    const open = this.inline?.kind === "column-new";
    return v_flex().id("add-column").w(160).flex_none()
      .when(open, (el) => el.child(h_flex().h(36).items_center()
        .child(inputField(t, this.nameState, this.nameFocused).w_full())))
      .when(!open, (el) => el.child(h_flex().h(36).items_center()
        .child(button(t, "add-column-btn", "Add column",
          (cx) => this.openInline("column-new", null, "", cx), "text"))));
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
    const shown = this.projects.find((p) => p.id === this.projectId) ?? this.board?.project ?? null;
    if (this.confirm?.kind === "project" && shown && shown.id === this.confirm.id) {
      parts.push(this.projectConfirm(t, shown, cx));
    }
    if (this.menu?.kind === "project" && shown) {
      parts.push(this.projectMenu(t, shown, cx));
    }
    parts.push(this.showArchived ? renderArchived(this, t, cx) : this.boardView(t, cx));
    return shell.children(parts);
  }
}

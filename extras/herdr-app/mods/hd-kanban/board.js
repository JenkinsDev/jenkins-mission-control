// The kanban board: project pills, columns of cards, inline add/rename fields,
// floating menus and confirms (hd-pop), and dragging: a card by its body, a
// column by its header, each as a ghost at the pointer with a slot where it lands.
// It also holds the switch to the Priority and Dependencies views of the same cards.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex, InputState } from "gpui-base";
import { checking, theme, terminals, agents, openOverlay, pickFolder } from "herdr";
import {
  listProjects, getBoard, createProject, updateProject, deleteProject, getChanges,
  createColumn, updateColumn, deleteColumn, createCard, moveCard, updateCard, deleteCard,
  createFeature, updateFeature,
} from "./api.js";
import { ensureServer } from "./start.js";
import { button, mark, inputField, linkLine, priorityColor, priorityName } from "./ui.js";
import { readBoard, rankOf, PRIORITIES } from "./graph.js";
import { searchBoard } from "./search.js";
import { priorityView } from "./priority.js";
import { dependenciesView } from "./dependencies.js";
import { renderArchived } from "./archived.js";
import { inFeature, filterBoard, dropPosition, featuresOfCard } from "./features.js";
import { featuresButton, filterChip, featureFields, resetFields, readFields, layers } from "./featurelist.js";
import { openMenu, deliverPick } from "./menu.js";
import { sky } from "./sky.js";
import { startAgentOn } from "./agent.js";
import { countText, tagLabel } from "./items.js";
import { selectedMachine } from "./machine.js";

const wait = (cx, ms) => new Promise((resolve) => cx.timer.after(ms, () => resolve()));
const plus = () => svg("mods/workspace-chrome/plus.svg").size(14);
const VIEWS = [["board", "Board"], ["priority", "Priority"], ["dependencies", "Dependencies"]];
// How solid a column is over the sky behind it (hex alpha).
const WELL = "c4";
const more = () => svg("mods/hd-kanban/more.svg").size(18);
const searchIcon = () => svg("mods/hd-kanban/search.svg").size(14);
// The place a dragged card or column will land: an empty outline of its size.
const slot = (t, height) => div().flex_none().rounded(8).border(1).border_dashed().border_color(t.accent + "99").bg(t.accent + "14")
  .when(height !== undefined, (el) => el.w_full().h(height));

const cardSummary = (c) => ({
  id: c.id,
  column_id: c.column_id,
  position: c.position,
  title: c.title,
  agent: c.agent,
  priority: c.priority ?? null,
  rev: c.rev,
  notes: Array.isArray(c.notes) ? c.notes.length : (c.notes ?? 0),
  archived: Boolean(c.archived),
  updated_at: c.updated_at,
  has_description: c.description !== undefined ? Boolean(c.description) : Boolean(c.has_description),
  features: c.features ?? [],
  items: c.items ?? { done: 0, total: 0 },
  tags: c.tags ?? [],
});

// What the board showed last. Herdr starts this mod fresh on every layout
// switch, so the first frame draws this copy while the server is asked again.
const LAST = "kanban.last";
const PROJECT = "kanban.project";
// Keys that remember a project or cache the last board are per machine; this
// computer keeps the plain names.
const machineKey = (key, machine) => (machine ? `${key}@${machine}` : key);
function lastShown(machine) {
  try {
    const last = JSON.parse(localStorage.getItem(machineKey(LAST, machine)));
    return Array.isArray(last?.projects) && Array.isArray(last.board?.columns) ? last : null;
  } catch {
    return null;
  }
}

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
    this.machine = selectedMachine();
    this.gen = 0; // bumps when the selected machine changes
    this.projects = [];
    this.archivedProjects = [];
    this.showArchived = false;
    this.board = null;
    this.rev = 0;
    this.offline = false;
    this.offlineMessage = "";
    this.error = "";
    this.loaded = false;
    this.projectId = localStorage.getItem(machineKey(PROJECT, this.machine)) || null;
    const saved = localStorage.getItem("kanban.view");
    this.view = VIEWS.some(([name]) => name === saved) ? saved : "board";
    this.model = null; // the shown board read by graph.js, fresh in every render
    this.hovered = null; // the card pointed at in Priority and Dependencies
    this.linked = new Set(); // that card and the cards it is linked to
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
    this.searching = false;
    this.searchFocused = false;
    this.featureSlug = null; // the feature the board is filtered to
    this.featuresOpen = false;
    this.featurePane = "list"; // list, new, archived, or archive:<id> for the confirm
    this.featureError = "";
    this.featureBusy = false;
    this.featureFields = featureFields((cx) => this.createFeature(cx));
    this.handle = cx.focus_handle();
    const last = lastShown(this.machine);
    if (last && last.board.project?.id === this.projectId) {
      this.projects = last.projects;
      this.archivedProjects = last.archivedProjects ?? [];
      this.board = last.board;
      this.loaded = true;
    }
    this.nameState = InputState.new({ placeholder: "Name" });
    this.nameState.on("focus", (_e, cx) => { this.nameFocused = true; cx.notify(); });
    this.nameState.on("blur", (_e, cx) => { this.nameFocused = false; cx.notify(); });
    this.nameState.on("submit", (_e, cx) => this.submitName(cx));

    this.cardState = InputState.new({ placeholder: "Card title" });
    this.cardState.on("focus", (_e, cx) => { this.cardFocused = true; cx.notify(); });
    this.cardState.on("blur", (_e, cx) => { this.cardFocused = false; cx.notify(); });
    this.cardState.on("submit", (_e, cx) => this.submitCard(cx));

    this.searchState = InputState.new({ placeholder: "Search cards" });
    this.searchState.on("focus", (_e, cx) => { this.searchFocused = true; cx.notify(); });
    this.searchState.on("blur", (_e, cx) => { this.searchFocused = false; cx.notify(); });
    this.searchState.on("change", (_e, cx) => cx.notify());

    if (checking()) return;
    cx.spawn(async (cx) => this.loop(cx, this.gen));
  }

  // Drops what the old machine showed and loads the new machine's board.
  switchMachine(cx) {
    this.machine = selectedMachine();
    this.gen++;
    this.seq++;
    this.projects = [];
    this.archivedProjects = [];
    this.showArchived = false;
    this.board = null;
    this.rev = 0;
    this.offline = false;
    this.offlineMessage = "";
    this.error = "";
    this.loaded = false;
    this.model = null;
    this.hovered = null;
    this.linked = new Set();
    this.inline = null;
    this.addingCard = null;
    this.press = null;
    this.drag = null;
    this.searching = false;
    this.featureSlug = null;
    this.featuresOpen = false;
    this.nameBusy = false;
    this.cardBusy = false;
    this.projectId = localStorage.getItem(machineKey(PROJECT, this.machine)) || null;
    if (!checking()) {
      const gen = this.gen;
      cx.spawn(async (cx) => this.loop(cx, gen));
    }
  }

  async loop(cx, gen = this.gen) {
    let sync = true;
    let started = false; // whether a missing server has been started once
    for (;;) {
      if (gen !== this.gen) return;
      try {
        if (sync) {
          await this.reload(gen);
          if (gen !== this.gen) return;
          sync = false;
          cx.notify();
        }
        const { rev } = await getChanges(this.rev);
        if (gen !== this.gen) return;
        if (rev !== this.rev) {
          await this.reload(gen);
          if (gen !== this.gen) return;
          cx.notify();
        }
      } catch (e) {
        if (gen !== this.gen) return;
        if (e?.code === "offline") {
          sync = true;
          if (!started) {
            started = true;
            if (this.machine === null && await ensureServer(cx)) {
              if (gen !== this.gen) return;
              continue;
            }
            if (gen !== this.gen) return;
          }
          this.offline = true;
          this.offlineMessage = e?.message ?? "The kanban server isn't running.";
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

  async reload(gen = this.gen) {
    // The shown project's board is asked for along with the list. It is asked
    // for again below if the list says another project should show.
    const seq = this.seq;
    const guess = this.projectId;
    const [list, guessed] = await Promise.all([
      listProjects(),
      guess ? getBoard(guess).catch((e) => { if (e?.code === "offline") throw e; return null; }) : null,
    ]);
    if (gen !== this.gen) return;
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
      localStorage.removeItem(machineKey(PROJECT, this.machine));
      localStorage.removeItem(machineKey(LAST, this.machine));
      if (typeof rev === "number") this.rev = rev;
      return;
    }
    const board = guessed && wanted === guess ? guessed : await getBoard(wanted);
    if (gen !== this.gen || seq !== this.seq) return;
    this.projectId = wanted;
    localStorage.setItem(machineKey(PROJECT, this.machine), wanted);
    this.board = board;
    // The older of the two, so a change between the answers is asked for again.
    if (typeof board.rev === "number") rev = typeof rev === "number" ? Math.min(rev, board.rev) : board.rev;
    if (typeof rev === "number") this.rev = rev;
    this.remember();
  }

  remember() {
    const { projects, archivedProjects, board } = this;
    localStorage.setItem(machineKey(LAST, this.machine), JSON.stringify({ projects, archivedProjects, board }));
  }

  fail(e, cx) {
    if (e?.code === "offline") {
      this.offline = true;
      this.offlineMessage = e?.message ?? "The kanban server isn't running.";
    } else this.error = e?.message ?? String(e);
    cx.notify();
  }

  runAction(cx, fn, apply) {
    const gen = this.gen;
    cx.spawn(async (cx) => {
      try {
        const res = await fn();
        if (gen !== this.gen) return;
        this.error = "";
        this.offline = false;
        apply?.(res, cx);
      } catch (e) {
        if (gen !== this.gen) return;
        this.fail(e, cx);
        return;
      }
      cx.notify();
    });
  }

  selectProject(id, cx) {
    if (!id || this.projectId === id) return;
    this.projectId = id;
    localStorage.setItem(machineKey(PROJECT, this.machine), id);
    this.seq++;
    this.board = null;
    this.inline = null;
    this.addingCard = null;
    this.press = null;
    this.drag = null;
    this.searching = false;
    this.searchState.set_value("");
    this.searchState.blur();
    this.featureSlug = null;
    this.setFeaturesOpen(false, cx);
    const seq = this.seq;
    const gen = this.gen;
    cx.spawn(async (cx) => {
      try {
        const board = await getBoard(id);
        if (seq !== this.seq || this.projectId !== id || gen !== this.gen) return;
        this.board = board;
        if (typeof board.rev === "number") this.rev = Math.max(this.rev, board.rev);
        this.error = "";
        this.offline = false;
        this.loaded = true;
        this.remember();
      } catch (e) {
        if (gen !== this.gen) return;
        if (e?.code === "offline") {
          this.offline = true;
          this.offlineMessage = e?.message ?? "The kanban server isn't running.";
        } else this.error = e?.message ?? String(e);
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
        localStorage.removeItem(machineKey(PROJECT, this.machine));
        cx.notify();
      }
    } else {
      cx.notify();
    }
  }

  startServer(cx) {
    const gen = this.gen;
    cx.spawn(async (cx) => {
      const ok = await ensureServer(cx);
      if (!ok || gen !== this.gen) return;
      try {
        await this.reload(gen);
        if (gen !== this.gen) return;
        this.error = "";
      } catch (e) {
        if (gen !== this.gen) return;
        if (e?.code === "offline") {
          this.offline = true;
          this.offlineMessage = e?.message ?? "The kanban server isn't running.";
        } else this.error = e?.message ?? String(e);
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
    const gen = this.gen;
    if (inline.kind === "project-new") {
      cx.spawn(async (cx) => {
        try {
          const board = await createProject(value);
          if (gen !== this.gen) return;
          this.error = "";
          this.offline = false;
          this.projects = [...this.projects, { ...board.project, cards: 0 }]
            .sort((a, b) => a.name.localeCompare(b.name));
          this.projectId = board.project.id;
          localStorage.setItem(machineKey(PROJECT, this.machine), board.project.id);
          this.seq++;
          this.board = board;
          if (typeof board.rev === "number") this.rev = Math.max(this.rev, board.rev);
          this.loaded = true;
          this.nameBusy = false;
          this.closeInline(cx);
        } catch (e) {
          if (gen !== this.gen) return;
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
          if (gen !== this.gen) return;
          this.applyProject(project);
        } else if (inline.kind === "column-rename") {
          const col = await updateColumn(inline.id, { name: value });
          if (gen !== this.gen) return;
          const existing = this.board?.columns.find((c) => c.id === col.id);
          if (existing) existing.name = col.name;
        } else if (inline.kind === "column-new") {
          const projectId = this.projectId;
          const col = await createColumn(projectId, value);
          if (gen !== this.gen) return;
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
        if (gen !== this.gen) return;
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
    openOverlay({ mod: "hd-kanban", kind: "dialog", width: 800, height: 0.84,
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
    const gen = this.gen;
    cx.spawn(async (cx) => {
      try {
        const card = await createCard(columnId, title);
        if (gen !== this.gen) return;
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
        if (gen !== this.gen) return;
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

  // Moves the column on the local board at once, then on the server. A refused
  // move reloads the board.
  moveColumnTo(col, target, cx) {
    const cols = this.board?.columns ?? [];
    const index = cols.findIndex((c) => c.id === col.id);
    if (index < 0 || target < 0 || target >= cols.length || target === index) return;
    cols.splice(target, 0, cols.splice(index, 1)[0]);
    cols.forEach((c, i) => { c.position = i; });
    cx.notify();
    const projectId = this.projectId;
    const gen = this.gen;
    cx.spawn(async (cx) => {
      try {
        await updateColumn(col.id, { position: target });
        if (gen !== this.gen) return;
        this.error = "";
        this.offline = false;
      } catch (e) {
        if (gen !== this.gen) return;
        this.fail(e, cx);
        if (e?.code !== "offline") await this.refetchBoard(projectId, gen);
      }
      cx.notify();
    });
  }

  // Puts the server's board back after a move it refused.
  async refetchBoard(projectId, gen = this.gen) {
    try {
      const board = await getBoard(projectId);
      if (gen !== this.gen || this.projectId !== projectId) return;
      this.board = board;
      if (typeof board.rev === "number") this.rev = Math.max(this.rev, board.rev);
    } catch (err) {
      if (gen !== this.gen) return;
      if (err?.code === "offline") {
        this.offline = true;
        this.offlineMessage = err?.message ?? "The kanban server isn't running.";
      }
    }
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
  // The dragged thing leaves the board and follows the pointer as a ghost. A
  // slot of its size shows where it will land. Drop places count the board
  // without the dragged thing, so a slot's index is the position it gets.

  // Where in the pressed element the pointer took hold, and how big it is.
  grip(e) {
    return {
      x: e.position.x, y: e.position.y, active: false,
      gx: e.local_position?.x ?? 0, gy: e.local_position?.y ?? 0,
      w: e.bounds?.width ?? 284, h: e.bounds?.height ?? 64,
    };
  }

  cardDown(card, col, index, e) {
    this.suppressClick = false;
    this.press = { kind: "card", id: card.id, columnId: col.id, index, ...this.grip(e) };
  }

  columnDown(col, index, e) {
    this.press = { kind: "column", id: col.id, index, ...this.grip(e) };
  }

  priorityDown(card, rank, e) {
    this.suppressClick = false;
    this.press = { kind: "priority", id: card.id, rank, ...this.grip(e) };
  }

  priorityHover(rank, cx) {
    const drag = this.drag;
    if (drag?.kind !== "priority" || drag.overRank === rank) return;
    drag.overRank = rank;
    cx.notify();
  }

  hoverCard(id, over, cx) {
    const next = over ? id : (this.hovered === id ? null : this.hovered);
    if (next === this.hovered) return;
    this.hovered = next;
    cx.notify();
  }

  // Over a column's left half the slot goes before it, over its right half after.
  columnHover(place, e, cx) {
    const drag = this.drag;
    if (drag?.kind !== "column") return;
    const half = (e.bounds?.width ?? 300) / 2;
    const over = place + (e.local_position.x > half ? 1 : 0);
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

  // Over a card's top half the slot goes before it, over its bottom half after.
  cardHover(col, place, e, cx) {
    if (this.drag?.kind !== "card") return;
    const half = (e.bounds?.height ?? 40) / 2;
    this.setDrop(col.id, place + (e.local_position.y > half ? 1 : 0), cx);
  }

  dropAtEnd(col, cx) {
    const drag = this.drag;
    if (drag?.kind !== "card") return;
    const keep = inFeature(this.featureSlug);
    this.setDrop(col.id, col.cards.filter((c) => c.id !== drag.id && keep(c)).length, cx);
  }

  windowMove(e, cx) {
    const press = this.press;
    if (!press) return;
    if (e.pressed_button !== "left") {
      this.press = null;
      this.drag = null;
      cx.notify();
      return;
    }
    if (!press.active) {
      const dx = e.position.x - press.x;
      const dy = e.position.y - press.y;
      if (dx * dx + dy * dy < 16) return;
      press.active = true;
      this.drag = {
        kind: press.kind, id: press.id, fromIndex: press.index, overIndex: press.index,
        gx: press.gx, gy: press.gy, w: press.w, h: press.h,
      };
      if (press.kind === "card") {
        this.drag.fromColumn = press.columnId;
        this.drag.overColumn = press.columnId;
      }
      if (press.kind === "priority") this.drag.overRank = press.rank;
    }
    // The ghost follows the pointer; positions here are against the view's box.
    const at = e.local_position ?? e.position;
    this.drag.x = at.x;
    this.drag.y = at.y;
    cx.notify();
  }

  windowUp(_e, cx) {
    const press = this.press;
    const drag = this.drag;
    this.press = null;
    this.drag = null;
    if (!press || !drag) return;
    cx.notify();
    if (drag.kind === "column") {
      const col = this.board?.columns.find((c) => c.id === drag.id);
      if (col) this.moveColumnTo(col, drag.overIndex, cx);
      return;
    }
    this.suppressClick = true;
    if (drag.kind === "priority") {
      if (drag.overRank !== press.rank) this.setPriority(drag.id, drag.overRank, cx);
      return;
    }
    const target = this.board?.columns.find((c) => c.id === drag.overColumn);
    if (!target) return;
    const position = dropPosition(target.cards, inFeature(this.featureSlug), drag.id, drag.overIndex);
    if (target.id === drag.fromColumn && position === drag.fromIndex) return;
    this.commitMove(drag.id, target.id, position, cx);
  }

  // Moves the card on the local board at once, then on the server. A refused
  // move reloads the board.
  commitMove(cardId, columnId, position, cx) {
    const moved = this.applyMove(cardId, columnId, position);
    cx.notify();
    if (!moved) return;
    const projectId = this.projectId;
    const gen = this.gen;
    cx.spawn(async (cx) => {
      try {
        const card = await moveCard(cardId, columnId, position);
        if (gen !== this.gen) return;
        if (this.board && this.projectId === projectId) {
          for (const col of this.board.columns) {
            const existing = col.cards.find((c) => c.id === card.id);
            if (existing) { Object.assign(existing, cardSummary(card)); break; }
          }
        }
        this.error = "";
        this.offline = false;
      } catch (e) {
        if (gen !== this.gen) return;
        this.fail(e, cx);
        if (e?.code !== "offline") await this.refetchBoard(projectId, gen);
      }
      cx.notify();
    });
  }

  // Changes the priority on the local board at once, then on the server. A
  // refused change reloads the board.
  setPriority(id, rank, cx) {
    const card = this.board?.columns.flatMap((c) => c.cards).find((c) => c.id === id);
    if (!card) return;
    const priority = PRIORITIES[rank] ?? null;
    card.priority = priority;
    cx.notify();
    const projectId = this.projectId;
    const gen = this.gen;
    cx.spawn(async (cx) => {
      try {
        await updateCard(id, { priority });
        if (gen !== this.gen) return;
        this.error = "";
        this.offline = false;
      } catch (e) {
        if (gen !== this.gen) return;
        this.fail(e, cx);
        if (e?.code !== "offline") await this.refetchBoard(projectId, gen);
      }
      cx.notify();
    });
  }

  showView(name, cx) {
    this.view = name;
    localStorage.setItem("kanban.view", name);
    this.showArchived = false;
    this.hovered = null;
    this.addingCard = null;
    this.searching = false;
    this.searchState.set_value("");
    this.searchState.blur();
    if (this.inline?.kind.startsWith("column")) this.inline = null;
    cx.notify();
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

  // ---- features: the popover, the filter, and the menu behind a card's count ----

  setFeaturesOpen(open, cx) {
    this.featuresOpen = open;
    if (!open) {
      this.featurePane = "list";
      this.featureError = "";
    }
    cx.notify();
  }

  showFeaturePane(pane, cx) {
    this.featurePane = pane;
    this.featureError = "";
    if (pane === "new") resetFields(this.featureFields, cx, () => this.featuresOpen && this.featurePane === "new");
    cx.notify();
  }

  // Shows only the cards of `slug`, or every card when it is null.
  filterTo(slug, cx) {
    this.featureSlug = slug;
    if (this.searching) this.closeSearch(cx);
    this.setFeaturesOpen(false, cx);
  }

  askArchiveFeature(feature, cx) {
    this.showFeaturePane(`archive:${feature.id}`, cx);
  }

  // Runs a feature change, then reads the board again for the new states.
  featureAction(cx, fn, after) {
    if (this.featureBusy) return;
    this.featureBusy = true;
    const projectId = this.projectId;
    const gen = this.gen;
    cx.spawn(async (cx) => {
      try {
        await fn();
        if (gen !== this.gen) return;
        this.error = "";
        this.offline = false;
        await this.refetchBoard(projectId, gen);
        if (gen !== this.gen) return;
        after?.();
      } catch (e) {
        if (gen !== this.gen) return;
        if (this.featurePane === "new") this.featureError = e?.message ?? String(e);
        else this.fail(e, cx);
      }
      this.featureBusy = false;
      cx.notify();
    });
  }

  createFeature(cx) {
    const { slug, title, missing } = readFields(this.featureFields);
    if (missing) { this.featureError = missing; cx.notify(); return; }
    this.featureAction(cx, () => createFeature(this.projectId, slug, title), () => { this.featurePane = "list"; });
  }

  archiveFeature(feature, cx) {
    this.featureAction(cx, () => updateFeature(feature.id, { archived: true }), () => {
      if (this.featureSlug === feature.slug) this.featureSlug = null;
      this.featurePane = "list";
    });
  }

  restoreFeature(feature, cx) {
    this.featureAction(cx, () => updateFeature(feature.id, { archived: false }), () => {
      if (!this.board?.archived_features?.length) this.featurePane = "list";
    });
  }

  // The menu behind a card's feature count: picking one filters the board to it.
  featureMenu(card, cx) {
    const features = featuresOfCard(card, this.board?.features);
    openMenu(cx, {
      title: "Show the cards of",
      width: 240,
      items: features.map((feature) => ({ label: feature.title, run: (cx) => this.filterTo(feature.slug, cx) })),
    });
  }

  // ---- search ----

  openSearch(cx) {
    this.searching = true;
    this.searchState.set_value("");
    cx.notify();
    cx.timer.after(50, () => { if (this.searching) this.searchState.focus(); });
  }

  closeSearch(cx) {
    this.searching = false;
    this.searchState.set_value("");
    this.searchState.blur();
    this.handle.focus();
    cx.notify();
  }

  // ---- keyboard (Esc closes the top inline thing) ----

  key(e, cx) {
    if (e.key !== "escape") return;
    if (this.searching) { cx.stop_propagation(); this.closeSearch(cx); }
    else if (this.inline) { cx.stop_propagation(); this.closeInline(cx); }
    else if (this.addingCard !== null) { cx.stop_propagation(); this.closeAddCard(cx); }
  }

  // ---- rendering ----

  projectRow(t, cx) {
    const projects = this.projects;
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

    const filtered = (this.board?.features ?? []).find((f) => f.slug === this.featureSlug);
    if (filtered && !this.searching && !this.showArchived) right.push(filterChip(this, t, filtered));
    // An older server has no features, and then the button stays away.
    if (Array.isArray(this.board?.features)) right.push(featuresButton(this, t));
    if (this.board) right.push(this.viewSwitch(t));
    if (this.board) right.push(button(t, "kanban-search", searchIcon(), (cx) => this.openSearch(cx), "ghost"));

    return h_flex().id("project-row").h(48).flex_none().px(24).gap(8).items_center()
      .child(h_flex().flex_1().min_w(0).gap(8).items_center().overflow_x_scrollbar().children(items))
      .when(right.length > 0, (el) => el.child(h_flex().flex_none().gap(8).items_center().children(right)));
  }

  // Looks like the title bar's view switch.
  viewSwitch(t) {
    return h_flex().flex_none().p(2).gap(2).rounded(6).bg(t.raised).border(1).border_color(t.border)
      .children(VIEWS.map(([name, label]) => {
        const on = this.view === name && !this.showArchived;
        return h_flex().id(`kanban-view-${name}`).h(24).px(12).items_center().rounded(4).cursor_pointer()
          .text_size(12).text_color(on ? t.foreground : t.muted)
          .when(on, (el) => el.bg(t.hover))
          .when(!on, (el) => el.hover((s) => s.text_color(t.foreground)))
          .on_click((_e, cx) => { cx.stop_propagation(); if (!on) this.showView(name, cx); })
          .child(label);
      }));
  }

  setProjectFolder(project, cx) {
    cx.notify();
    const gen = this.gen;
    cx.spawn(async (cx) => {
      let folder;
      try {
        folder = await pickFolder();
      } catch (e) {
        if (gen !== this.gen) return;
        this.fail(e, cx);
        return;
      }
      if (!folder || gen !== this.gen) return;
      try {
        const updated = await updateProject(project.id, { folder });
        if (gen !== this.gen) return;
        this.applyProject(updated);
        this.error = "";
        this.offline = false;
      } catch (e) {
        if (gen !== this.gen) return;
        this.fail(e, cx);
        return;
      }
      cx.notify();
    });
  }

  // A column is a well with a header bar. The header is the handle that drags
  // the column; the well holds the cards.
  columnHeader(t, col, count = col.cards.length) {
    return [
      div().min_w(0).truncate().text_size(13).font_semibold().text_color(t.foreground).child(col.name),
      h_flex().h(18).min_w(18).px(6).flex_none().items_center().justify_center().rounded(9)
        .bg(t.hover).text_size(11).text_color(t.muted).child(String(count)),
    ];
  }

  // `index` is the column's place on the board, `place` its place among the
  // columns that aren't being dragged.
  renderColumn(t, col, index, place, cx) {
    const renaming = this.inline?.kind === "column-rename" && this.inline.id === col.id;
    const adding = this.addingCard === col.id;
    const cardDrag = this.drag?.kind === "card" ? this.drag : null;
    const target = cardDrag?.overColumn === col.id;
    const keep = inFeature(this.featureSlug);
    const cards = col.cards.filter(keep);

    const header = h_flex().id(`column-header-${col.id}`).h(42).flex_none().pl(12).pr(6).gap(8).items_center()
      .bg(t.surface + "cc").border_b(1).border_color(t.border)
      .when(!renaming, (el) => el.cursor_grab()
        .on_mouse_down("left", (e, _cx) => { if (!e.modifiers?.alt) this.columnDown(col, index, e); }))
      .on_mouse_move((_e, cx) => this.setDrop(col.id, 0, cx))
      .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); this.columnMenu(col.id, cx); })
      .on_click((e, cx) => { if (e.modifiers?.alt) this.columnMenu(col.id, cx); })
      .when(renaming, (el) => el.child(inputField(t, this.nameState, this.nameFocused).flex_1().min_w(0)))
      .when(!renaming, (el) => el.children(this.columnHeader(t, col, cards.length)).child(div().flex_1()))
      .child(button(t, `column-add-${col.id}`, plus(), (cx) => this.openAddCard(col.id, cx), "ghost"))
      .child(button(t, `column-menu-${col.id}`, more(), (cx) => this.columnMenu(col.id, cx), "ghost"));

    const shown = cardDrag ? cards.filter((c) => c.id !== cardDrag.id) : cards;
    const scrollChildren = [];
    shown.forEach((card, i) => {
      if (target && cardDrag.overIndex === i) scrollChildren.push(slot(t, cardDrag.h));
      scrollChildren.push(this.renderCard(t, col, card, col.cards.indexOf(card), i));
    });
    if (target && cardDrag.overIndex >= shown.length) scrollChildren.push(slot(t, cardDrag.h));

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

    return v_flex().id(`column-${col.id}`).w(300).h_full().min_h(0).flex_none().rounded(10).overflow_hidden()
      .bg(t.chrome + WELL).border(1).border_color(target ? t.accent + "80" : t.border)
      .on_mouse_move((e, cx) => this.columnHover(place, e, cx))
      .child(header)
      .child(v_flex().id(`column-cards-${col.id}`).w_full().flex_1().min_h(0).gap(8).p(8)
        .overflow_y_scrollbar().children(scrollChildren));
  }

  cardBody(t, card) {
    const meta = [div().flex_none().child(card.id)];
    const rank = rankOf(card);
    if (rank < PRIORITIES.length) {
      meta.push(div().flex_none().child("·"));
      meta.push(div().flex_none().text_color(priorityColor(t, rank)).child(priorityName(rank)));
    }
    const line = linkLine(t, this.model, card);
    if (card.notes > 0) {
      meta.push(div().flex_none().child("·"));
      meta.push(div().flex_none().child(`${card.notes} ${card.notes === 1 ? "note" : "notes"}`));
    }
    const count = countText(card.items);
    if (count) {
      meta.push(div().flex_none().child("·"));
      meta.push(h_flex().id(`card-items-${card.id}`).flex_none().items_center().child(count));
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
    const features = featuresOfCard(card, this.board?.features);
    if (features.length) {
      meta.push(div().flex_none().child("·"));
      meta.push(h_flex().id(`card-features-${card.id}`).flex_none().gap(4).px(4).items_center().rounded(4).cursor_pointer()
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .tooltip(features.map((f) => f.title).join(", "))
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click((_e, cx) => { cx.stop_propagation(); this.featureMenu(card, cx); })
        .child(layers()).child(String(features.length)));
    }
    // Both tags mean the card waits on the user, so both take the needs-you
    // colour, as on the phone.
    const tags = (card.tags ?? []).map((tag) => {
      const color = t.blocked;
      return h_flex().id(`card-tag-${card.id}-${tag}`).h(18).px(6).flex_none().items_center().rounded(4)
        .bg(color + "1f").border(1).border_color(color + "80").text_size(10.5).text_color(color)
        .child(tagLabel(tag));
    });
    return v_flex().px(12).py(10).gap(6)
      .child(div().text_size(13).text_color(t.foreground).line_height("18px")
        .whitespace_normal().max_h(54).overflow_hidden().child(card.title))
      .child(h_flex().min_w(0).gap(6).items_center().text_size(12).text_color(t.dim).children(meta))
      .when(tags.length > 0, (el) => el.child(h_flex().min_w(0).gap(4).items_center().flex_wrap().children(tags)))
      .when(line !== null, (el) => el.child(line));
  }

  // `index` is the card's place in its column, `place` its place among the
  // cards that aren't being dragged.
  renderCard(t, col, card, index, place) {
    return v_flex().id(`card-${card.id}`).w_full().flex_none().rounded(8).bg(t.surface).border(1).border_color(t.border).cursor_pointer()
      .hover((s) => s.border_color(t.dim))
      .on_mouse_down("left", (e, _cx) => { if (!e.modifiers?.alt) this.cardDown(card, col, index, e); })
      .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); this.cardMenu(card.id, cx); })
      .on_mouse_move((e, cx) => this.cardHover(col, place, e, cx))
      .on_click((e, cx) => {
        cx.stop_propagation();
        if (this.suppressClick) { this.suppressClick = false; return; }
        if (e.modifiers?.alt) this.cardMenu(card.id, cx);
        else this.openCard(card.id);
      })
      .child(this.cardBody(t, card));
  }

  // What is being dragged, drawn over the board at the pointer. It has no id
  // and no handlers, so the pointer still reaches the drop places under it.
  ghost(t) {
    const drag = this.drag;
    if (!drag || drag.x === undefined || !this.board) return null;
    const lifted = (el) => el.absolute().left(drag.x - drag.gx).top(drag.y - drag.gy).w(drag.w)
      .border(1).border_color(t.accent).shadow_lg().opacity(0.96);
    if (drag.kind !== "column") {
      const card = this.board.columns.flatMap((c) => c.cards).find((c) => c.id === drag.id);
      return card ? lifted(v_flex().rounded(8).bg(t.raised)).child(this.cardBody(t, card)) : null;
    }
    const col = this.board.columns.find((c) => c.id === drag.id);
    if (!col) return null;
    const count = col.cards.length;
    return lifted(v_flex().rounded(10).overflow_hidden().bg(t.chrome))
      .child(h_flex().h(42).flex_none().px(12).gap(8).items_center().bg(t.raised).border_b(1).border_color(t.border)
        .children(this.columnHeader(t, col)))
      .child(div().px(12).py(10).text_size(12).text_color(t.dim)
        .child(count === 0 ? "No cards" : `${count} ${count === 1 ? "card" : "cards"}`));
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
    items.push({
      label: cols[index].done ? "Don't count as done" : "Count as done",
      run: on((col, cx) => this.runAction(cx, () => updateColumn(id, { done: !col.done }), (updated) => {
        const now = this.board?.columns.find((c) => c.id === id);
        if (now) now.done = updated.done;
      })),
    });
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
    const card = col.cards.find((x) => x.id === id);
    const on = (fn) => (cx) => { if (columnOf()) fn(cx); };
    const others = this.board.columns.filter((c) => c.id !== col.id);
    openMenu(cx, {
      items: [
        { label: "Open", run: on(() => this.openCard(id)) },
        ...(card.agent ? [] : [{ label: "Start agent", run: on(() => startAgentOn(card, this.board.project)) }]),
        { label: "Set priority", run: on((cx) => this.priorityMenu(id, cx)) },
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

  priorityMenu(id, cx) {
    openMenu(cx, {
      items: [0, 1, 2, 3, 4].map((rank) => ({
        label: priorityName(rank), separated: rank === PRIORITIES.length,
        run: (cx) => this.setPriority(id, rank, cx),
      })),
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
      .rounded(10).bg(t.chrome + "99").border(1).border_color(t.border).cursor_pointer().text_size(12).text_color(t.muted)
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_click((_e, cx) => { cx.stop_propagation(); this.openInline("column-new", null, "", cx); })
      .child(plus())
      .child("Add column");
  }

  offlineView(t, cx) {
    const message = this.offlineMessage || "The kanban server isn't running";
    return v_flex().flex_1().items_center().justify_center().gap(8).text_size(13).text_color(t.dim)
      .child(div().text_size(13).text_color(t.muted).child(message))
      .when(this.machine === null, (el) => el
        .child(button(t, "kanban-start", "Start", (cx) => this.startServer(cx), "primary"))
        .child(div().text_size(12).text_color(t.dim).child("node ~/.local/share/jenkins-mission-control/extras/kanban/server.mjs")));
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
    if (this.view === "priority") return priorityView(this, t);
    if (this.view === "dependencies") return dependenciesView(this, t);
    return h_flex().id("board").w_full().flex_1().min_h(0).items_stretch().gap(16)
      .px(24).pt(16).pb(20).overflow_x_scrollbar()
      .children(this.boardColumns(t, cx))
      .child(this.renderAddColumn(t, cx));
  }

  // ---- search: the field and the matching cards grouped by column ----

  searchRow(t, cx) {
    return h_flex().id("kanban-search-row").h(44).flex_none().px(24).gap(8).items_center()
      .child(inputField(t, this.searchState, this.searchFocused).w(320))
      .child(button(t, "kanban-search-close", "Cancel", (cx) => this.closeSearch(cx), "text"));
  }

  searchHint(t, text) {
    return v_flex().id("kanban-search").w_full().flex_1().min_h(0).px(24).pt(16).pb(20)
      .child(div().text_size(13).text_color(t.dim).child(text));
  }

  renderSearchCard(t, card) {
    return v_flex().id(`search-card-${card.id}`).w_full().flex_none().rounded(8).bg(t.surface).border(1).border_color(t.border).cursor_pointer()
      .hover((s) => s.border_color(t.dim))
      .on_click((_e, cx) => { cx.stop_propagation(); this.openCard(card.id); })
      .child(this.cardBody(t, card));
  }

  searchGroup(t, column, cards) {
    return v_flex().id(`search-column-${column.id}`).w(300).h_full().min_h(0).flex_none().rounded(10).overflow_hidden()
      .bg(t.chrome + WELL).border(1).border_color(t.border)
      .child(h_flex().h(42).flex_none().pl(12).pr(6).gap(8).items_center().bg(t.surface + "cc").border_b(1).border_color(t.border)
        .child(div().min_w(0).truncate().text_size(13).font_semibold().text_color(t.foreground).child(column.name))
        .child(h_flex().h(18).min_w(18).px(6).flex_none().items_center().justify_center().rounded(9)
          .bg(t.hover).text_size(11).text_color(t.muted).child(String(cards.length))))
      .child(v_flex().id(`search-cards-${column.id}`).w_full().flex_1().min_h(0).gap(8).p(8).overflow_y_scrollbar()
        .children(cards.map((card) => this.renderSearchCard(t, card))));
  }

  searchView(t) {
    const query = (this.searchState.value() ?? "").trim();
    const name = this.board?.project?.name ?? "";
    if (!query) return this.searchHint(t, `Search ${name} by title, card number, agent or tag.`);
    const groups = searchBoard(this.board.columns, query, (card) => {
      const term = card.agent ? liveTerminal(card.agent) : null;
      return term ? (term.name || card.agent) : "";
    });
    if (!groups.length) return this.searchHint(t, `No cards match \u201c${query}\u201d.`);
    return h_flex().id("kanban-search").w_full().flex_1().min_h(0).items_stretch().gap(16)
      .px(24).pt(16).pb(20).overflow_x_scrollbar()
      .children(groups.map(({ column, cards }) => this.searchGroup(t, column, cards)));
  }

  // The columns in order. While one is dragged it is left out and a slot of
  // its width stands where it will land.
  boardColumns(t, cx) {
    const cols = this.board.columns;
    const drag = this.drag?.kind === "column" ? this.drag : null;
    if (!drag) return cols.map((col, i) => this.renderColumn(t, col, i, i, cx));
    const out = [];
    cols.filter((col) => col.id !== drag.id).forEach((col, place) => {
      if (drag.overIndex === place) out.push(slot(t).w(300).h_full().rounded(10));
      out.push(this.renderColumn(t, col, cols.indexOf(col), place, cx));
    });
    if (drag.overIndex >= cols.length - 1) out.push(slot(t).w(300).h_full().rounded(10));
    return out;
  }

  render(cx) {
    if (this.machine !== selectedMachine()) this.switchMachine(cx);
    deliverPick();
    const t = theme();
    const shell = v_flex().id("kanban").relative().size_full().min_h(0).overflow_hidden().bg(t.background)
      .track_focus(this.handle)
      .on_key_down((e, cx) => this.key(e, cx))
      .on_window_mouse_move((e, cx) => this.windowMove(e, cx))
      .on_window_mouse_up("left", (e, cx) => this.windowUp(e, cx))
      .on_size_change((size, cx) => {
        if (this.size?.width === size.width && this.size?.height === size.height) return;
        this.size = size;
        cx.notify();
      })
      .children(sky(this.size));
    if (this.offline) return shell.child(this.offlineView(t, cx));
    if (!this.loaded) return shell;
    // A feature that left the board (archived) no longer filters it.
    if (this.featureSlug && this.board && !(this.board.features ?? []).some((f) => f.slug === this.featureSlug)) {
      this.featureSlug = null;
    }
    // Priority and Dependencies show only the filtered cards. The board view
    // filters its columns itself and keeps every link for the lines under cards.
    this.model = this.board
      ? readBoard(this.view === "board" ? this.board : filterBoard(this.board, this.featureSlug)) : null;
    const archivedCards = this.board?.archived?.length ?? 0;
    if (this.showArchived && archivedCards + this.archivedProjects.length === 0) this.showArchived = false;

    const parts = [this.projectRow(t, cx)];
    if (this.error) {
      parts.push(div().flex_none().px(24).pb(6).text_size(12).text_color(t.blocked).child(this.error));
    }
    if (this.searching && this.board) parts.push(this.searchRow(t, cx), this.searchView(t));
    else parts.push(this.showArchived ? renderArchived(this, t, cx) : this.boardView(t, cx));
    const ghost = this.ghost(t);
    if (ghost) parts.push(ghost);
    return shell.children(parts);
  }
}

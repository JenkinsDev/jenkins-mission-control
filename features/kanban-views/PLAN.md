# Kanban views: priority and dependencies

## Goal
The board shows where each card is. It doesn't show which cards matter most
or which cards wait for others. People already work around this by typing
"P0 · 01" into titles. Kanban gets two more views of the same cards, so a
project reads as a roadmap from left to right.

## Approach
Kanban has one switch with three views: **Board**, **Priority** and
**Dependencies**. The agreed look is in [notes/mock.html](notes/mock.html).
Its links, and the priorities on the Tidy cards, are made up.

- **Board**: today's board. Cards also show their priority and, when they
  wait for something, "After TI-12".
- **Priority**: columns Urgent, High, Normal, Low and No priority. Dragging a
  card to another column changes its priority. Cards stand in the order their
  dependencies allow, then the furthest along the board first. A card that blocks a
  urgent or high priority one, however far behind it, says so.
- **Dependencies**: each group of linked cards is a map with the first work
  on the left. The group with the most urgent card is at the top. Cards with
  no links are listed at the bottom.

Priority and Dependencies leave out finished cards.

### Edits, in order
1. `extras/kanban/src/store.mjs` (riskiest, it upgrades the live database):
   `SCHEMA_VERSION` 2 and an upgrade step in `openStore` that runs in one
   transaction.
   - `cards.priority INTEGER`, null or 0 to 3.
   - `columns.done INTEGER NOT NULL DEFAULT 0`, set to 1 on columns named
     "Done". New projects get it on their Done column.
   - `links (id, kind, from_card, to_card)`, unique, removed with its cards.
     `kind` is `needs` or `with`.
   - `updateCard` takes `priority` without a `rev`. `updateColumn` takes
     `done`. New `addLink` and `removeLink`. Boards and cards return
     priorities and links.
   - Refused: a card linked to itself, a link to another project, a repeated
     link, and a `needs` link that would make a loop. The loop check treats
     cards joined by `with` as one card.
2. `src/validate.mjs`, `src/http.mjs`: `priority` and `done` in the existing
   PATCH routes, `POST /links`, `DELETE /links/:id`.
3. `src/mcp.mjs`: `set_priority`, `link_cards`, `unlink_cards`.
4. `extras/herdr-app/mods/hd-kanban/`:
   - `api.js`: the new calls.
   - `graph.js` (new): order, groups and map positions, with no drawing in it.
   - `priority.js` and `dependencies.js` (new): the two views.
   - `board.js`: the switch in `projectRow`, the labels in `cardBody`,
     Priority in `cardMenu`, "Counts as done" in `columnMenu`. The shown view
     is remembered. The Priority view reuses the card drag.
   - `card.js`: Priority, Needs, Needed by and Goes with in the side column.
5. Tests for the upgrade, links, loops and the new tools, then docs.

## Decisions
- **Three views under Kanban** (user's choice). Rejected: a Roadmap entry
  with its own switch, and one view with lanes and lines together, which was
  confusing to read.
- **Priority is the left to right direction in its view** (user's choice).
  Rejected: columns by what can start now.
- **No dates.** Positions come from priorities and links.
- **A column setting says what is done.** Rejected: treating the last column
  as done, because new columns are added last.
- **An archived card no longer holds anything up.**

- **The upgrade saves a copy of the old database first**, because Herdr can
  restart the server at any time.
- **Cards show their column's name where the mock says Ready or In
  progress**, because columns are named by the user.
- A two-way dependency means "goes with": the two cards are finished
  together. If each had to wait for the other, neither could start.
- A waiting card can still be moved or started. The label only warns
  (user's choice, as is the two-way meaning).

## Scope
Out of scope: dates, estimates, links between projects, ranking cards by hand
inside a priority, drawing a link by dragging between cards, and changing the
"P0 · 01" titles that exist.

## Docs
`docs/setup/kanban.md`, `docs/setup/herdr.md`, `features/kanban/notes/contract.md`.

## Status
IN PROGRESS

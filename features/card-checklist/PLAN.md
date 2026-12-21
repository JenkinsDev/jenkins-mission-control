# Card checklist, tags and history

## Now
Built and checked by tests on 2026-12-21: the contract, the server, the
bridge allowlist, the desktop view, the phone screens (layout 4 of
`design/checklist-r1.html`, decision #187) and the docs. Nothing is live.
The running kanban servers are still on schema 6. What is left is MC-71:
restart the server and bridge on this Mac and david-desktop, sync the skill,
build the phone app, and David's look at the desktop and the phone.

## Goal
A kanban card holds a title, a description and notes. Nothing on it can be
ticked, so progress and "what's left" end up in notes, and "Done when"
sentences in descriptions are never checked. On 2026-12-21 this machine had
121 cards. None used markdown checkboxes, 38 wrote a "Done when" or
verification sentence in prose, and VO-46 was finished and then reopened
because its closure "covered reproduction only".

Four gaps are closed here:
- a card has no checklist,
- verification steps are prose that `finish_card` ignores,
- a card waiting for David's check, or with an open decision, looks like any
  other card,
- moves, claims and finishes are not recorded.

## Approach

### Data, schema 7
Additive. A version 6 database is copied to `kanban.db.v6-<ms>` and upgraded
in one transaction. No existing row changes and no board gets a new column.

```sql
CREATE TABLE card_items (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  card_id  TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,              -- dense, from 0, within the card
  kind     TEXT NOT NULL,                 -- 'todo', 'check' or 'human_check'
  text     TEXT NOT NULL,                 -- 1 to 300 characters, one line
  state    TEXT NOT NULL DEFAULT 'open',  -- 'open', 'done' or 'skipped'
  note     TEXT,                          -- how it was verified, or why it was skipped
  done_by  TEXT,
  done_at  INTEGER
);
CREATE TABLE card_events (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  card_id    TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL,
  actor      TEXT,                        -- agent address, 'user', or NULL
  detail     TEXT,                        -- JSON, for example the two column names of a move
  created_at INTEGER NOT NULL
);
CREATE INDEX card_items_by_card ON card_items(card_id, position);
CREATE INDEX card_events_by_card ON card_events(card_id, id);
```

### Rules
- **Kinds.** A `todo` is a step of the work. A `check` is a verification
  step the agent performs. A `human_check` is one only David performs.
  Checks of both kinds are optional.
- **Ticking.** Changing an item needs no card `rev`. An agent that ticks a
  `check` gives a `note` saying how it verified it. Skipping any item needs
  a reason in `note`. A `human_check` is ticked by David in a view, or by
  an agent he has told to do it, which gives a `note` like any other check.
- **Limits.** 50 items on a card. Item text is 1 to 300 characters on one
  line. An item note is up to 2000 characters.
- **Tags** are worked out by the server and come on every card summary as
  `tags`. Nobody sets them by hand.
  - `needs_verification`: a `human_check` is open, every `todo` and `check`
    is done or skipped, and an agent has claimed the card at some point
    (read from the history). The tag doesn't depend on `finish_card`.
  - `decision`: the card has an open decision callout. A decision never
    moves a card.
- **History.** One event per created, moved, claimed, released, archived,
  restored, and item ticked, skipped or reopened. The actor is the
  agent when the tool names one, `user` for REST calls, and null otherwise.
  Existing cards start with no history.

### finish_card
`finish_card` refuses with `conflict` while any item is open, David's checks
included, and names the open items. Nothing changes. With every item done or
skipped it works as it does today.

- Open `todo` or `check`: the agent ticks each one or skips it with a
  reason, then calls again.
- Only `human_check` items open: the refusal says the card waits for David
  and tells the agent to add a note on what to look at and release the card
  with `release_card`. The card stays in its column with the
  `needs_verification` tag.
- When David ticks his last check in a view, the card has nothing open. He
  drags it to Done, or tells an agent to finish it.

A card without items behaves exactly as it does today.

### Shapes, routes and tools
- `CardSummary` gains `items: {done, total}` and `tags`. `Card` gains
  `items: [Item]` and `events: [Event]`.
- REST: `POST /cards/:id/items`, `PATCH /items/:id`, `DELETE /items/:id`.
- MCP: `add_items` and `check_item`. `create_card` and `create_cards`
  accept `items`. `get_card` prints `## Checklist (2 of 5)` with each
  item's id, kind and state. The board text shows the count and the tags on
  a card line.
- The bridge allowlist and `docs/contracts/mobile.md` gain the three item
  routes. An older phone app keeps working, because every change adds
  fields.

### Desktop (`extras/herdr-app/mods/hd-kanban/`)
- `card.js`: a Checklist section above Notes with tick, skip, add and
  remove, and a History section below Notes.
- `board.js`: the item count and the two tags on the card face.
- `search.js`: a filter for each tag.

### Phone (`extras/mobile/src/`)
- `core/kanban.ts`, `screens/kanban/useCardData.ts`: the new shapes and the
  item calls, per machine, refused cleanly when that machine is offline.
- `screens/kanban/index.tsx`: the same sections in the card sheet and the
  same tags on cards, with the same names, order and colours as the
  desktop. The layout goes through design-exploration first.

### Rollout
Schema 7 goes on this Mac and on david-desktop, each with a bridge restart,
and the phone gets a new build. The upgrade is run against a copy of the
real database before either live server. This is the least reversible step.

## Decisions
- **Build all four gaps** (David, #166): checklist with optional checks, a
  state for cards waiting on his check, open decisions shown on the card,
  and card history.
- **`finish_card` refuses while any item is open, David's checks included**
  (David, #167 and his correction the same day). A card is never finished
  while it still needs verification. Rejected: finishing anyway and listing
  what was left, because an agent reads past a warning. Also rejected: my
  first draft, where `finish_card` succeeded with David's checks open and
  set a `finished_at` mark. The skip with a reason keeps a stale item from
  stranding a card.
- **An agent may tick David's check when he tells it to** (David). The
  history records who ticked it.
- **The server never moves a card to Done by itself.** My first draft moved
  it when David ticked his last check. With `finish_card` blocked until
  then, the move is David's drag or an agent's `finish_card`.
- **Verification and decisions are tags, and the card stays where it is**
  (David, #168 and #169). Rejected: a "Needs Human Verification" column on
  every board, which David raised and then dropped, and moving the card to
  Done with a mark. A decision can be open without blocking, so it can't be
  a column.
- **Tags are derived by the server.** A general labels feature stays out of
  scope, as in the first kanban plan.
- **Items are rows of their own.** Rejected: markdown checkboxes in the
  description. Ticking one needs the card's `rev` and a rewrite of the
  whole text, and the board would have to parse markdown to count them.
- **An agent that leaves a card waiting on David posts a callout** (David,
  #197), as well as the note. The refusal message, the skill and
  `extras/rules/done.md` say so.
- **The verification tag needs an earlier claim.** Without that a card
  created with only a `human_check` would show the tag before any work.
- **No backfilled history.** Past moves were never recorded.

## Scope
In scope: everything under Approach, on the server, the bridge, the desktop
view and the phone.

Out of scope: a failed state for checks (David leaves the check open and
writes a note), nested items, checklist templates, due dates, hand-set
labels, and history for cards that exist today.

## Docs
- `docs/contracts/kanban.md` (first, before code)
- `docs/contracts/mobile.md`
- `docs/setup/kanban.md`, `docs/setup/herdr.md`, `docs/setup/mobile.md`
- `skills/feature-development-flow/SKILL.md` and the MCP `instructions`
  line, so agents add items when they create cards

## Status
IN PROGRESS

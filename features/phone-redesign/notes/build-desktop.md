# Desktop build: Kanban search

Kanban search on the desktop Herdr board, in `extras/herdr-app/mods/hd-kanban/`.

## What was built and where

- `search.js`: pure matching and grouping, no drawing code.
  `matchesCard(card, agentTitle, query)` does a case-insensitive substring
  match against the card title, card number and holding agent's title, with
  the query trimmed. `searchBoard(columns, query, agentTitleOf)` returns the
  matching cards grouped by column in the board's order and leaves out
  columns with no matches. An empty query returns no groups.
- `test/search.test.mjs`: node tests for matching, field boundaries, empty
  queries, grouping order and skipping empty columns.
- `search.svg`: the mock's search icon (viewBox 0 0 24 24, circle cx 11 cy 11
  r 6.5, path M16 16l4 4, stroke width 2, round caps and joins).
- `board.js`:
  - `projectRow` adds a ghost icon button (`kanban-search`) at the right of
    the board header. It calls `openSearch`.
  - `openSearch` sets `searching`, clears the query and focuses the field.
    `closeSearch` clears, blurs and closes, returning focus to the board.
    Escape in `key` closes search first, before inline fields or add-card.
  - `searchRow` shows an `inputField` (placeholder `Search cards`, width 320)
    and a `Cancel` text button. `selectProject` and `showView` also clear
    and close search.
  - `searchView` shows the hint `Search <board name> by title, card number or
    agent.` with an empty query, and `No cards match “<query>”.` when nothing
    matches. Otherwise it shows `searchGroup` columns in the board's own
    order and desktop board styling (300 wide well, 42 high header with name
    and count, cards reuse `cardBody`). Clicking a result calls `openCard`,
    the same action as clicking a card on the board.
- Matching the agent title uses the live terminal's `name`, the same value
  the card meta line shows, falling back to its address when `name` is empty.

The desktop board has no per-column colour field or mapping of its own;
search groups therefore use the board's existing column and card theme
colours. The phone mock's fixed To do / In progress / Done colours are not
applied to desktop columns.

## Values

The desktop uses the board's existing gpui component values rather than the
390 px phone layout, since the brief asks for the same feature suited to a
wide window. Text wording and icon geometry come from the r29 mock.

| Element | Built in | Values taken |
| --- | --- | --- |
| Search button | `board.js` `projectRow` | ghost `button` 28 x 28, rounded 6, icon `search.svg` 14, in the 48 high project row, right group gap 8 |
| Search field | `board.js` `searchRow` | `inputField` 32 high, padding x 10, rounded 6, 1 border, 13 text, placeholder `Search cards`, width 320; row height 44, px 24, gap 8 |
| Close button | `board.js` `searchRow` | text `button` 28 high, px 8, rounded 6, 12 text, label `Cancel` |
| Empty hint | `board.js` `searchHint` | 13 text, `t.dim`, padding x 24, pt 16, pb 20; `Search <board name> by title, card number or agent.` |
| No match hint | `board.js` `searchHint` | same styles; `No cards match “<query>”.` with curly quotes as in the mock |
| Results | `board.js` `searchView`, `searchGroup`, `renderSearchCard` | 300 wide columns, gap 16, px 24, pt 16, pb 20; header 42 high, pl 12 pr 6 gap 8, 13 semibold name, count pill 18 high rounded 9 px 6 11 text; cards 8 gap, padding 8, `cardBody` values, rounded 8, `t.surface`, 1 `t.border`, click opens card |

## Checks

- `node --test extras/herdr-app/mods/hd-kanban/test/*.test.mjs`: 5 tests
  passed. (Node 24 treats a directory argument such as
  `extras/herdr-app/mods/hd-kanban/test/` as a module path, the same as the
  existing `hd-inbox/test/` folder, so the glob was used.)
- `node --check` on `board.js` and `search.js`: passed.
- Not verified: the desktop UI cannot be run from this delegate session. The
  user should check the search button in the board header, opening and
  focus, Escape and Cancel, hint and no-match wording, column groups and
  clicking a result.

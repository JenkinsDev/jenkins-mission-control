# Brief: Inbox lanes fill the window, and fold to a slim rail

Follow-up to the lanes already in `extras/herdr-app/mods/hd-inbox/main.js`
(see `lane()` and `render()`). Re-read the file before editing; it also holds
callout code from another agent (calloutBlock, closedAgentsCard, the spawn
loop). Keep all of that.

The look to match is `features/inbox-columns/notes/mock-r3.html`, variant
**A. Slim rail** (CSS: `.lane`, `.head`, `.vA` rules). Open it in a text
editor; don't run a browser.

## What to change
1. Lane widths fill the window. Track the lanes row's width with
   `.on_size_change((size, cx) => ...)` on the row (see how
   `hd-kanban/board.js` `render()` stores `this.size` and only notifies when
   it changed). Then in `render()`:
   - folded lanes are 72 wide,
   - each open lane is `max(360, floor((rowWidth - 72 * foldedCount) / openCount))`,
   - before the first size arrives, use 360.
   Keep the width explicit on each lane (`.w(...)`) so
   `.transition("width", { duration: 180, easing: "ease-out" })` still
   animates folding and unfolding. The row keeps `overflow_x_scrollbar()`, so
   it scrolls sideways only when the lanes don't fit.
2. The cards container inside an open lane takes the lane's computed width
   (replace the fixed 330 everywhere in `lane()`), so the cards don't reflow
   while the width animates. The header of an open lane also uses it.
3. Folded lane, the slim rail, replaces the current folded strip:
   - width 72, `overflow_hidden()`, right divider as now, the same lane id
     (so the transition works), the whole rail clickable to open it,
   - a header exactly like an open lane's header in height (64), 3px top
     line and gradient fade, but holding only the count, centred, 20px
     semibold, in the lane's count colour. No status mark, no name.
   - below the header, the rest of the rail filled with the lane colour at
     about 4% (`colour + "0a"`).
4. Nothing else changes: card design, callouts, fold state in
   `localStorage` (`fold.<key>`), Idle starting folded, the empty state.

## Scope
- Edit only `extras/herdr-app/mods/hd-inbox/main.js`.
- No git writes; I commit. No production commands, no deploys, no data
  changes. Don't run `scripts/herdr-reload.sh` or restart Herdr.

## Check
- `herdr-app check extras/herdr-app/mods/hd-inbox`
- `node --check extras/herdr-app/mods/hd-inbox/main.js`
- `node --test extras/herdr-app/mods/hd-inbox/test/*.mjs`

## Report
If something here can't be done as written, stop and report. Report with
`hc send t9k "<report>"`: what changed, what each check printed, and anything
you couldn't do.

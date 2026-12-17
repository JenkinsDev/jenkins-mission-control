# Brief: Inbox lanes in hd-inbox

You're changing the Herdr Inbox mod at
`extras/herdr-app/mods/hd-inbox/main.js`. It's plain JavaScript that builds
UI with gpui-kit (types are in `hd-inbox/gpui-kit.d.ts`; grep it, don't read
it whole, it's 23k lines).

## Read first
- `features/inbox-columns/PLAN.md` for what was decided.
- `features/inbox-columns/notes/mock-r2.html`, variant **C. Big counts**.
  This is the look to match. Take values from its CSS (`.vC` rules and the
  shared `.lane`, `.lane-head`, `.card` rules).
- `extras/herdr-app/mods/hd-inbox/main.js` as it is now. Re-read it right
  before you edit: another agent may have added callout code to `init()`,
  `model()` and `card()`. Keep every line of theirs.
- For a horizontally scrolling row of vertically scrolling columns, copy
  the pattern in `extras/herdr-app/mods/hd-kanban/board.js`: `boardView()`
  (`overflow_x_scrollbar()` on the row) and `renderColumn()` (`h_full()`,
  `min_h(0)`, `flex_none()`, the cards list with `flex_1().min_h(0)` and
  `overflow_y_scrollbar()`).

## What to build
1. `render()`: replace the stacked sections with four lanes side by side, in
   this order: Needs you (blocked), Finished (done), Working, Idle. Always
   show all four lanes, even empty ones (empty lane body says
   "Nothing here"; Idle says "No idle agents"). Keep the existing empty
   state when there are no agents at all. The row fills the view, scrolls
   sideways, and each lane scrolls vertically on its own. No max width.
2. Lane, open: width 330, no fill, a 1px `t.border` divider on its right.
   Header 64 tall, a 3px line across its top in the status colour
   (`t.blocked`, `t.done`, `t.working`, `t.idle`), and under that a fade
   from the status colour at about 14% opacity to transparent. Use
   `Background.linear_gradient(180, colour + "24", colour + "00")` from
   gpui-kit; `.bg()` takes a Color, so check in gpui-kit.d.ts how to fill an
   element with a Background (hd-tabs/main.js and hd-kanban/card.js use
   `paint_path`). If a gradient fill isn't possible cleanly, use a flat
   `colour + "14"` and say so in your report.
   In the header: a large count (26px, semibold, in the status colour;
   Idle's count in `t.muted`), and beside it the lane name (12px, semibold,
   `t.muted`). No status dot in an open header.
3. Folding: clicking a lane header folds it to a strip 56 wide, and clicking
   again opens it. Animate the width with
   `.transition("width", { duration: 180, easing: "ease-out" })` on the lane
   (it needs a stable `.id()`). A folded strip shows the status mark (the
   existing `mark()`) with the count under it, centred, and no cards. Lanes
   must not reflow their cards while the width animates: give the cards'
   container a fixed width of 330 and `overflow_hidden()` on the lane.
   Fold state per lane is kept in `localStorage` as `fold.<key>` = "1" or
   "0". When a lane has no saved value, Idle starts folded unless the old
   key `idle.open` is "1"; the others start open. Replace the existing
   `this.folded` and `toggle()`.
4. Cards: same data and actions as today, restacked for the narrow lane.
   Outline `t.border`, rounded 8, padding 12, **no fill** (transparent),
   and on hover the fill becomes `t.hover` and the outline `t.dim`. Remove
   the 3px left stripe. Top: status mark, then name over the meta line
   (space › tab · tool · age), both truncating. Under it the "doing" line,
   indented 24 to line up with the name. Under that, a row of the buttons
   (Reply / Peek / Open, as today) indented 24, with the close ✕ button at
   the right end of that row when it shows today. The close confirm and the
   sub-agent rows stay, under the buttons. Sub-agent rows: drop the fixed
   `w(172)` on the name; name then tool on one line, the message under it,
   all truncating. Keep `setAgentOrder()`.
5. Keep every other behaviour: open on click, peek, hover tracking, 30s age
   timer, the close confirm, "+N more".

## Callout code already in main.js (keep all of it)
Another agent added callouts; `git diff extras/herdr-app/mods/hd-inbox/main.js`
shows it. Keep, unchanged in behaviour:
- the imports from ./api.js, ./callouts.js, ./callouts-view.js and `wait`,
- the `cx.spawn` loop in `init()`,
- the callout lines in `model()` and `doing()`,
- in `card()`, the `.when(Boolean(card.callouts?.length), ...)` that adds
  `calloutBlock(...)`: keep it directly under the "doing" line, before the
  buttons row,
- in `render()`, the closed-agents card: a lane with `closed: true` shows
  `closedAgentsCard(t, this, closed)` first in its list, and its count is
  `cards.length + 1`. Since all four lanes now always show, drop the
  `.filter(...)` on sections, but the "no agents at all" empty state must
  only show when there are no cards and no closed callouts.

## Scope
- You may edit only `extras/herdr-app/mods/hd-inbox/main.js`. Don't touch
  `api.js`, `callouts.js`, `callouts-view.js` or anything else in the mod.
  If callout code exists in `card()`, keep it in place under the "doing"
  line.
- No git writes; I commit. No production commands, no deploys, no data
  changes.
- Don't run `scripts/herdr-reload.sh` or restart Herdr. The user runs it.

## Check
- `herdr-app check extras/herdr-app/mods/hd-inbox` must pass.
- `node --check extras/herdr-app/mods/hd-inbox/main.js`.
- Run the mod's tests: `node --test extras/herdr-app/mods/hd-inbox/test/`.
  They belong to the callouts agent; don't edit them.

## Stop and report
If something in this brief can't be done as written, or you'd need to change
a file outside scope, stop and report instead of guessing. Report with
`hc send t9k "<report>"`: what you changed, what the check printed, and
anything you couldn't do.

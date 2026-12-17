# Brief: drag to resize Inbox lanes

Add width resizing to the open lanes in
`extras/herdr-app/mods/hd-inbox/main.js` (`lane()` and `render()`).
Re-read the file before editing; it also holds callout code from another
agent (calloutBlock, closedAgentsCard, the spawn loop). Keep all of that.

## Reference
Copy the drag pattern from `extras/herdr-app/mods/hd-kanban/board.js`:
`on_mouse_down("left", ...)` on the handle to start, then
`on_window_mouse_move` and `on_window_mouse_up("left", ...)` on the root to
follow and finish (see `columnDown`, `windowMove`, `windowUp` and lines
~1160-1170). Events carry `e.position.x` and `click_count`. Types are in
`hd-inbox/gpui-kit.d.ts` (grep it; it's 23k lines). There is a
`cursor_col_resize()`.

## What to build
1. Each open lane gets a resize handle on its right edge: an absolutely
   placed strip 6 wide, full height, centred on the lane's right border
   (the lane needs `relative()`; the handle must not be clipped by the
   lane's `overflow_hidden()`, so put it as the last child with
   `right(0)` and width 6 if overflow clipping gets in the way). It shows
   `cursor_col_resize()`. On hover, and while dragging, it draws a 2px line
   in `t.accent` at the border; otherwise it's invisible.
2. Dragging it sets that lane's width: start width plus how far the pointer
   moved, clamped to 280..900. Redraw while dragging.
3. Widths are saved per lane in `localStorage` as `width.<key>` (a number)
   when the drag ends. A lane with a saved width uses it. Lanes without one
   share what's left, as now: `max(360, floor((rowWidth - 72 * folded -
   savedWidths) / lanesWithoutSaved))`. If every open lane has a saved
   width, the row just scrolls or leaves space at the end.
4. Double-clicking the handle (`click_count === 2` on mouse down) clears
   that lane's saved width, so it goes back to sharing.
5. While a lane is being dragged, leave out its
   `.transition("width", ...)`, so the width follows the pointer directly.
   Folding and unfolding still animate.
6. Folded rails (72 wide) have no handle and aren't resizable.
7. Starting a drag must not fold the lane or open a card: stop propagation
   on the handle's mouse down and click.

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

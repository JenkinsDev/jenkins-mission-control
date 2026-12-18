# Kanban view spec

The Herdr side of the kanban feature. The server it talks to is described
in [docs/contracts/kanban.md](../../../docs/contracts/kanban.md); use only the routes and shapes written there.

Read first: `~/.config/herdr-app/AGENTS.md` (sections "Mods", "A mod", "UI",
"The herdr module"), `~/.config/herdr-app/herdr.d.ts`, and our mods
`hd-inbox` (card style, buttons, sections), `hd-new` (text inputs, dialogs)
and `hd-side` (dragging with `on_window_mouse_move`). Follow their naming
and style.

## Files
```
extras/herdr-app/layouts/kanban.json     new
extras/herdr-app/mods/hd-kanban/
  mod.json      { "place": "none", "title": "Kanban" }
  main.js       the exported View: picks the board or the card dialog from props
  api.js        the server client; nothing else calls fetch
  start.js      starts the server through hc
  board.js      project row, columns, cards, drag
  card.js       the card dialog
  ui.js         small shared pieces: button, mark, text field frame
  menu.js       opens the hd-pop floating menu and runs the pick
  open.js       a copy of hd-peek/open.js (mods can't import each other)
  agent.js      opens the New dialog to start an agent on a card
extras/herdr-app/mods/hd-bar/main.js     third view entry, starts the server
extras/herdr-app/mods/hd-bar/start.js    a copy of hd-kanban/start.js
extras/herdr-app/mods/hd-new/main.js     accepts prefill props
extras/herdr-app/keys.json               cmd-3
```
Split differently only if a file passes about 300 lines for a good reason.

## Layout and keys
- `kanban.json` is `inbox.json` without the usage block: the `hd-bar` block
  (38 px, `window_drag`) and one `hd-kanban` block. Theme `hd-indigo`.
- `keys.json`: `cmd-3` switches to `kanban`, written like `cmd-1`.
- `hd-bar` `VIEWS` gets `["kanban", "Kanban", "⌘3"]`. Nothing else in the
  bar's look changes.

## api.js
```js
export const BASE = "http://127.0.0.1:4317";
// Resolves with the parsed body (null for 204). Rejects with
// { code, message, status } for an error answer, and with
// { code: "offline", message } when the server can't be reached.
export async function request(method, path, body) {}
```
Plus one named function per route the view uses (`listProjects()`,
`getBoard(id)`, `moveCard(id, columnId, position)` and so on) so the views
never build paths. `fetch` here takes `{ method, headers, body }` and
returns `{ status, ok, text(), json() }` only (see `ShellFetchOptions` in
`gpui-kit.d.ts`); there is no `AbortController`.

## start.js
```js
// Starts the server if it isn't answering. Resolves true when /health
// answers with name "mc-kanban", false when it still doesn't after starting.
export async function ensureServer(cx) {}
```
- `GET /health` first. If it answers as `mc-kanban`, done.
- Else `hc(["run", "--bg", "--no-parent", "--name", "mc-kanban", "--cwd",
  home(), "--", "node", home() +
  "/.local/share/jenkins-mission-control/extras/kanban/server.mjs"])`.
  A failure here (the name is taken because another copy is starting it) is
  not an error by itself.
- Then check `/health` up to 10 times, 300 ms apart, waiting with
  `cx.timer`, never `setTimeout`.
- Never called while `checking()` is true.
- `hd-bar` calls it once in `init` and ignores the result. `hd-kanban`
  calls it on start and from its Start button.

## Board (main view)
State kept in the view: `projects`, `board`, `rev`, `offline`, `error`.
The shown project id is in `localStorage` (`kanban.project`).

Loading and live updates, one loop started in `init` with `cx.spawn`:
1. `ensureServer`, then load the project list and the shown board.
2. Wait on `GET /changes?since=<rev>`. When the rev differs, reload the
   list and the board and `cx.notify()`. Repeat.
3. If a request fails as `offline`, show the offline state and try again
   every 5 s with `cx.timer`, without starting a second loop.
After the view's own mutation, apply the answer to local state at once and
let the loop bring the rest.

Layout, top to bottom, on `t.background`:
- **Project row** (48 px, padded like the Inbox body): one pill per
  unarchived project by name, the shown one filled with `t.hover`; a `New
  project` button at the end; on the right a `…` button for the shown
  project with Rename, Set folder (`pickFolder`), Archive and Delete.
- **Board**: the columns side by side, each 300 px wide, scrolling sideways
  when they don't fit and each column scrolling down by itself.
  - Column header: name (semibold, `t.muted`), card count (`t.dim`), a `+`
    button, and a `…` button with Rename, Move left, Move right, Delete.
  - Card: the Inbox card's frame (`t.surface`, 1 px `t.border`, 8 px
    corners, hover border `t.dim`). First line the title (13 px, up to 3
    lines). Second line in `t.dim` 12 px: the card id, then a note count
    when above zero, then the agent when set.
  - The agent on a card: look its address up in `terminals()`. Live: the
    status mark from the Inbox and its name. Not found: the text `agent
    ended` in `t.dim`.
  - Under the cards, `Add card` opens an inline title field; Enter creates
    the card and keeps the field open for the next one, Esc closes it.
  - A last narrow column holds `Add column`, which opens an inline name
    field.
- **Empty states**: no projects: `No projects yet` and a `New project`
  button. A column with no cards shows nothing but `Add card`.
- **Offline**: `The kanban server isn't running`, a `Start` button
  (`ensureServer`), and the command `node
  ~/.local/share/jenkins-mission-control/extras/kanban/server.mjs` in
  `t.dim`.
- **Errors** from a mutation show as one line under the project row in
  `t.blocked` until the next successful action. Show the server's message.

Inline name fields (new project, rename project, new column, rename
column) are one `InputState` reused, Enter saves, Esc cancels, an empty
value cancels.

Deleting: a project, a column or a card asks first in a floating
`hd-pop` popup at the pointer. A column that has cards also asks
which column takes them (the others listed as buttons); if it is the only
column the delete is not offered. Text for a project: `Delete <name>?` and
`Its <n> cards and their notes are deleted too. This can't be undone.`

### Drag
A card can be dragged to another place in its column or to another
column, as `hd-side` drags spaces:
- press on a card, and after the pointer moves 4 px it is a drag; a plain
  click still opens the card;
- while dragging, the card is drawn at 50% opacity in place and a 2 px
  `t.accent` line shows where it would land;
- release calls `moveCard`; the local board is updated first and the
  server's answer or the next reload corrects it; on an error the board
  reloads;
- a move with no left button pressed cancels the drag.

## Card dialog
Opened with `openOverlay({ mod: "hd-kanban", kind: "dialog", modal: true,
width: 640, height: 0.8, props: { view: "card", card: id } })`. `main.js`
renders `card.js` when `props().view === "card"`. It has its own
`/changes` loop and reloads the card when the rev differs, but never
replaces text the person is editing.

- Header: the card id in `t.dim`, a close button.
- Title: an `Input`. Description: rendered Markdown (`TextView.markdown`,
  raw HTML off) in a box at least 200 tall, or `No description yet.` A
  double click turns it into a `Textarea` 320 tall with `Cancel` and
  `Save`; Esc leaves the editor first and closes the dialog on the next
  press. `Save` appears when the title or description differs from the
  loaded card; it sends both with the loaded `rev`. On `conflict`, keep
  the person's text, show `This card changed while you were editing.` with
  `Reload` (drops their text) and `Keep editing`.
- Column: the project's columns as a row of pills; the card's is filled.
  Clicking another moves the card to its end.
- Agent: when set, the mark and name as on the board, `Peek`
  (`openPeek(address)`, live agents only) and `Unlink`. When not set, or
  ended, `Start agent`.
- Notes: oldest first, each with author, age (the Inbox's `ago`) and the
  body as rendered Markdown. Below them a `Textarea` and `Add note`; the
  author is `you`. A double click on a note whose author is `you` edits it
  in place (`PATCH /notes/:id`), with `Cancel` and `Save`. Notes by anyone
  else, agents included, can't be edited. A note has a small delete button
  on hover, with no confirm.
- Footer: `Archive` and `Delete` (delete asks first).

### Start agent
`agent.js` has `startAgentOn(card, project)`. The card dialog's button uses
it after closing itself, and so does `Start agent` in a card's menu on the
board, which is offered when the card has no agent. It opens the New dialog:
`openOverlay({ mod: "hd-new", kind: "dialog", width: 560, height: 600,
props: { folder: project.folder, brief, show: "workspace" } })`. `show` makes
the New dialog switch to the Workspace view once the agent starts, where its
new tab is the shown one. From the board the card has no description loaded,
so the brief leaves it out and the agent reads it with get_card. `brief` is:
```
Work on kanban card <id>: <title>

<description, when there is one>

The card is on the mc-kanban MCP server. Read it with get_card. Claim it
with claim_card, giving your $HC_TERMINAL_ID as the agent. Add a note when
you start, when you finish and when you are blocked, and move the card to
the column that fits as you go.
```

## hd-new change
Additive: with no props it behaves exactly as today.
- `props().brief` (string): the first-message field starts with it.
- `props().folder` (string): the dialog starts with that folder picked as
  the target on this machine, as if the person had searched and picked it.
  If an open space already has that folder, pick that space instead.

## Copy
Buttons and labels use sentence case and plain words, as written above.
No emoji, no text glyphs as icons except `…` and `+` on small buttons; use
the SVGs under `mods/workspace-chrome/` where one exists (`plus.svg`,
`x.svg`, `chevron-*.svg`).

## Checks
`herdr-app check extras/herdr-app/mods/hd-kanban`, and the same for
`hd-bar` and `hd-new`, must pass. `init` must do nothing with the network
or `hc` when `checking()` is true.

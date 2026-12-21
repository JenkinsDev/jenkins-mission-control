# Build spec

Read [../PLAN.md](../PLAN.md) first. Mods live in `extras/herdr-app/mods/`.
Herdr's API is in `~/.config/herdr-app/herdr.d.ts` and `gpui-kit.d.ts`, and
its mod guide is `~/.config/herdr-app/AGENTS.md`.

## Shared helper (already written)
Each of `hd-bar`, `hd-side`, `hd-inbox`, `hd-kanban`, `hd-usage`, `hd-peek` and `hd-new` has the same
`machine.js`. Use it and don't change it:

- `selectedMachine()`: the chosen machine's name, or null for this computer.
- `machineOnline(name)`: false when that machine's core can't be reached.
- `selectMachine(name)`: sets the choice (null for this computer).
- `machineOfAddress(address)`: "david-desktop/t3" gives "david-desktop", "t3" gives null.
- `localAddress(address)`: "david-desktop/t3" gives "t3".

`setShared` re-renders every mod, so a view notices a new choice in
`render()`. A view that loads data in a loop keeps the machine it loaded for,
and when `selectedMachine()` no longer matches, it drops what it has, bumps a
generation number and starts a fresh load at once. Results that come back
for an older generation are thrown away. A long poll on the old machine may
take up to 25 s to return, so never wait for it.

## A. Kanban routing (hd-kanban/api.js, hd-inbox/api.js)
New file `hd-kanban/remote.js`, with no `herdr` import, so node can test it:

- `curlArgs(base, method, path, body, maxSeconds)` returns the argument list
  for `curl`: `-sS`, `-X <method>`, `--max-time <maxSeconds>`,
  `-w "\n%{http_code}"`, and when `body` is not undefined,
  `-H "content-type: application/json" --data-binary <JSON.stringify(body)>`,
  then the URL `base + path`. JSON text never starts with `@`, so curl never
  reads it as a file name.
- `parseCurl(result, machine)` takes exec's `{code, stdout, stderr}`. On exit
  code 0 it splits stdout at its last newline and returns
  `{status: <number>, text: <the body>}`. Any other code throws
  `{code: "offline", message: "The kanban server isn't running on <machine>."}`.

In `request()` in `hd-kanban/api.js`: when `selectedMachine()` is null,
fetch as today. Otherwise run
`exec("curl", curlArgs(BASE, method, path, body, 40), {on: machine, timeout: 45000})`.
When exec rejects, throw `{code: "offline", message: "<machine> can't be reached."}`.
Both paths then go through the same status and JSON handling that exists
today, so callers see the same answers and errors as before.

Copy `remote.js` into `hd-inbox/` unchanged and make the same change to
`request()` in `hd-inbox/api.js`. The two `request()` functions stay the
same. Tests: `hd-kanban/test/remote.test.mjs` covers `curlArgs` with and
without a body and `parseCurl` for a 200, a 204 with an empty body, a 404
with an error body, and a failed exit code.

## B. Kanban views follow the machine (hd-kanban/board.js, card.js, main.js)
- The board reloads from scratch when the selected machine changes, as in
  "Shared helper" above: projects, board and `rev` cleared, loading shown,
  then the new machine's data.
- localStorage keys that remember a project or cache the last board
  (`kanban.project` and the one in `LAST`) are per machine. This computer
  keeps today's key names, and another machine adds `@<name>` to the end, so
  nothing saved today is lost.
- A card view that is open when the machine changes closes itself, since the
  same card id can exist on both machines.
- When the selected machine is offline, the board shows its offline state
  with the error's message, and keeps retrying the way it does today when
  the server is down.

## C. Inbox and sidebar filters (hd-inbox/main.js, hd-inbox/callouts.js, hd-side/spaces.js, hd-side/agents.js)
- Inbox: only lead agents with `machineOfAddress(a.address) === selectedMachine()`.
  Callouts come from the selected machine's kanban server (part A does the
  routing) and reload when the machine changes, as in "Shared helper".
- A callout's `agent` is the address on its own machine, without the prefix,
  while Herdr gives another machine's agents prefixed addresses. Match them
  with `localAddress()`. Add a test for that in `hd-inbox/test/callouts.test.mjs`
  if the matching lives in `callouts.js`.
- When the selected machine is offline, the Inbox says "<name> is offline.
  Its agents and callouts come back when it reconnects." in place of the
  lanes.
- Sidebar: the spaces list in `spaces.js` and the agent lists in `agents.js`
  show only the selected machine's spaces and agents (`space.machine ?? null`).
- No machine sections anywhere (David, 2026-12-21). The spaces list has no
  per-machine header, fold or + for any machine. The selected machine's
  spaces are drawn the way this computer's are today. Only these lines
  stay, with no header: the login guidance when it needs a login, the
  Connect line when it was rebuilt, "New space on <name>" when it has no
  spaces, and "<name> is offline." when it can't be reached.

## D. Bar control (hd-bar/main.js, hd-side/menus.js, hd-side/main.js)
Variant 4 of [machine-dropdown-r1.html](machine-dropdown-r1.html). Take the
values from there:
- A button just left of Phone, built like Phone: height 28, padding 12 each
  side, gap 6, corner 6, text 12. Tooltip: the machine's name or "This computer".
- On this computer: the `monitor` icon (14) and a `chevron-down` (12, dim),
  muted text, hover fill `t.hover` and foreground text.
- On another machine: the `server` icon, the machine's name and the chevron,
  text `t.accent`, fill the accent at alpha `1a` (`#a78bfa1a` in this theme),
  and alpha `26` on hover. Build the fill from `t.accent`, not a fixed colour.
- Icons: `svg("mods/workspace-chrome/<name>.svg")`, as `icon()` in
  `hd-side/menus.js` does.
- A click opens the existing machine menu:
  `openOverlay({mod: "hd-side", kind: "popup", width: 230, height: 320, props: {menu: "machines"}})`.
- In `menus.js`, the machines menu checks `selectedMachine()` (not the
  active space's machine), shows "Offline" beside a machine whose
  `machineOnline()` is false, and a pick calls `selectMachine(name)` before
  it selects or makes a space there, as it does today. Add machine and
  Manage machines stay.
- In `hd-side/main.js`, the footer loses its machine button. Settings stays.
- The bar keeps the choice in step with the user: when the active space
  changes to a space on another machine than the selected one (a jump from
  a notification or a key), it calls `selectMachine()` with that space's
  machine. It reacts only when the active space id changes, not whenever
  they differ, because a pick briefly leaves the old space active.
- The waiting count on the Inbox tab counts only the selected machine's
  agents.

## E. Everything else shows the selected machine only (hd-usage, hd-peek, hd-new)
David, 2026-12-21: everything on screen is the selected machine's. These
mods now have `machine.js` too.
- `hd-usage`: read usage and run the collector only on `selectedMachine()`,
  not on every connected machine, and read again at once when the choice
  changes. Readings from another machine are not merged in.
- `hd-peek`: "Next waiting" and anything else that lists other agents only
  counts agents on the selected machine.
- `hd-new`: the spaces it offers, and the space it finds for a folder, are
  only the selected machine's. New spaces and agents start on
  `selectedMachine()` instead of the active space's machine.

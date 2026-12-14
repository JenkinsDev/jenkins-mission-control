# Feasibility: Workspace and navigation

Design: `herdr-r14.html` (titlebar switch, sidebar, tab bar, New dialog).

## Verdicts

| Feature | Verdict | Basis |
|---|---|---|
| Two views as two layouts (Inbox, Workspace) | WORKS | `layouts/<name>.json`, `layout.switch {name?}` |
| ⌘1 / ⌘2 view switch | WORKS WITH CHANGES | Rebinds leave the shipped `cmd-1`/`cmd-2` tab bindings |
| Title bar switch with needs-you count | WORKS | `titlebar:"none"`, `window_drag`, `agents()` |
| Sidebar grouped by machine, status roll-up | WORKS | `spaces()`, `machines()`, `SpaceInfo.status` |
| Colour mark per space stored by mod | WORKS | `shared`/`setShared`, existing `space.colors` convention |
| Tab bar with status per tab | WORKS | `TabInfo.status`, `settled`, `active` |
| Tab right-click menu (Rename, Settle, Close) | WORKS | `openOverlay` popup, `tab.rename`/`tab.settle`/`tab.close` |
| "N settled" menu | WORKS | `TabInfo.settled`, `tab.select`/`tab.unsettle` |
| Auto-settle idle, seen tabs | WORKS WITH CHANGES | No event hook; mod polls/acts; active-tab settle edge |
| Unsettle when an agent needs you | WORKS | Built into `tab.settle`; mod can also call `tab.unsettle` |
| Settled state per screen | WORKS | Documented per-screen; `TabInfo.settled` |
| Lead agent renames its own tab | WORKS WITH CHANGES | `tab.rename` + `herdr.tab` label; no env var or documented CLI label read |
| New dialog: folder search local and remote | WORKS WITH CHANGES | `exec({on})`, `readTextFile({on})`; no folder-search or recent API |
| New dialog: `tab.new` vs `space.new`, argv, task, name | WORKS | Commands take all of these; `knownAgents()` gives `run` |
| New dialog: space colour | WORKS WITH CHANGES | No colour argument; save it after creation by diffing `spaces()` |

## Details

### Two layouts and switching
- Layouts are personal `layouts/*.json`; root `titlebar:"none"`, `traffic_lights:[x,y]`, `window_drag: true` on the bar block (AGENTS.md:316-321, 319-321; `layouts/main.json:207-208,234`). `window()` reports `platform`, `titlebar`, `buttons`, `fullscreen` (herdr.d.ts:338-346). Draw minimise/maximise/close only when `window().buttons` (sheet-tabs/main.js:374-377).
- `layout.switch {name}` (herdr.d.ts:91; `herdr-app commands layout.switch`). Selected space/tab are screen-global, so both layouts see the same active tab (`spaces()[i].active`, `TabInfo.active`, herdr.d.ts:117-118,149). Switching starts the other layout's mods fresh (AGENTS.md:1157-1160); keep persistent state in `shared`/`localStorage`. A layout switch closes `kind:"window"` overlays (herdr.d.ts:458); dialogs/popups are not named.
- `keys.json` already binds `cmd-1`..`cmd-9` to `tab.select:1..9` (keys.json:43-44). Rebind `cmd-1` to `{"command":"layout.switch","args":{"name":"inbox"}}` and `cmd-2` to `"workspace"`; binding objects with `args` are supported (AGENTS.md:735-736). Sections are `global`, `layout:<name>`, `terminal`, `mod:<name>` (AGENTS.md:727-728). Move `tab.select` to other keys in the design.
- Needs-you count: `agents().filter(a => a.status === "blocked").length` (herdr.d.ts:190,210). Optional Dock badge via `setBadge` (herdr.d.ts:353-357).

### Sidebar
- `spaces()` gives `id`, `name`, `machine` (null for this computer), `status` (most urgent: blocked > done > working > idle), `tabs` (herdr.d.ts:134-153,160). `machines()` lists local (`null`) and remote machines with `layout: "loading" | "ready" | "unavailable"` (herdr.d.ts:155-157). Group by `space.machine`; roll up a machine's status from its spaces' `status`.
- Mock shows "N working": count tabs with `tab.status === "working"` (`TabInfo.status`, herdr.d.ts:119-120). Note a tab's status is only its most urgent agent status, so a tab with working plus done agents reads `done`.
- Colour marks: store `{ [spaceId]: "#rrggbb" | themeColor }` in `shared("space.colors")` / `setShared` (herdr.d.ts:529-533). Shipped `spaces` and `picker` already do this (spaces/main.js:468,544-552; picker/main.js:13-30) and accept `#hex` or `ansiN`, so our marks agree with them. Prune removed ids; space ids are unique across machines (`machine/` prefix for remote, herdr.d.ts:107). Works; no changes.

### Tab bar, menus, settling
- Active-space tabs: `spaces().find(s => s.active).tabs`; per-tab `status`, `active`, `settled`, `settled_at`, `changed_at`, `working_since`, `name`, `named` (herdr.d.ts:109-132). Spinner is native `svg(...).spin(900)` (sheet-tabs/main.js:295).
- Right-click: `.on_mouse_down("right", ...)` on the tab opens a popup at the pointer with `openOverlay({ mod, kind:"popup", ... })` (sheet-tabs/main.js:290; herdr.d.ts:453-459). Items call `tab.rename {id, name}` ("": number again; no name asks), `tab.settle {id?}`, `tab.close {id?, confirmed?}` (herdr.d.ts:64-67; AGENTS.md:794-797). Close without `id`/`confirmed` on some actions opens Herdr's own confirm; use `tab.close {id}` and let it ask, or pass our own confirm dialog. Inline rename uses `InputState.new` + `Input` focused from `init` (picker/main.js:48; worktree/main.js:141-149,177-180; AGENTS.md:1367-1370); alternatively `tab.rename {id}` shows Herdr's prompt.
- "N settled": `tabs.filter(t => t.settled)`; popup lists them; click `tab.select {id}` (showing brings back, AGENTS.md:131-134) or `tab.unsettle {id}`. Works.
- Auto-settle: for each space tab with `!active && !settled && status === "idle"`, call `run("tab.settle", {id})`. Only `idle` counts as seen: `done` becomes `idle` once looked at (herdr.d.ts:188-189), and the mock's `isSettled` excludes blocked and active tabs. Shell tabs have `status:null`, so they never auto-settle. Mods re-render when `spaces()` changes (herdr.d.ts:159) and can use `cx.timer.every` (AGENTS.md:1240-1242); `run` takes effect right after the call returns (herdr.d.ts:57-59). Guard with the `settled` flag / last attempted id so render cannot loop, and put the logic in a mod block present in both layouts (or a shared block) since the active layout's copies run.
- Manual settle ⌃⇧S: bind `ctrl-shift-s` to `tab.settle` (default: shown tab), or to a mod command `<mod>.settle` that settles then selects the next unsettled tab (mod commands need a shown copy listening on `nextCommand()`, AGENTS.md:1137-1138). UNKNOWN: whether `tab.settle` on the active tab leaves another tab selected; test by settling the shown tab and reading `spaces()[i].tabs[active]`.
- Unsettle when needed: built in, "comes back when shown or when an agent in it needs you" (`herdr-app commands tab.settle`; AGENTS.md:131-134). Per screen: `settled` is screen-only (herdr.d.ts:108,123-125). A mod can also call `tab.unsettle` for any `settled && status === "blocked"` tab. UNKNOWN whether `done` (finished while away) also unsettles; test with a settled working tab whose agent finishes, or drive the mod's `tab.unsettle` on `blocked`/`done`. UNKNOWN whether `tab.select {id}` on a settled tab clears `settled`; docs say showing brings it back, verify once.

### Lead agent renames its own tab
- `tab.rename {id?, name}` exists (herdr.d.ts:66; AGENTS.md:794). Herdr labels terminals it starts `herdr.space=<id>` and `herdr.tab=<id>` (AGENTS.md:146-151); labels are local ids, remote app ids have `<machine>/` (AGENTS.md:150-151; herdr.d.ts:107). A mod reads them from `terminals()` (herdr.d.ts:263-270).
- No env var carries the tab id: `$HC_TERMINAL_ID` is the terminal address, not a pane/tab (`herdr-app --skill`), and core env is TERM/COLORTERM/TERM_PROGRAM only (`hc --skill`). Verified live: `hc ls --json` (even `--all`) omits `labels`, so an agent on a remote machine without `herdr-app` cannot read its `herdr.tab` label via `hc ls`. UNKNOWN: whether `hc get <t> --json` exposes labels (brief did not allow running it; test read-only).
- Local agent path, verified live: `herdr-app ls` prints each space > tab > terminal with `terminal` and `tab` ids; match `$HC_TERMINAL_ID`, then `herdr-app do tab.rename --id <tab id> --name "<name>"`. Design change: the New dialog's first message must tell the agent to do this (mock placeholder already says the agent names its tab).
- Remote agents: no `herdr-app` and no confirmed label read. Closest build: the dialog mod resolves the new tab id by diffing `spaces()` after `run("tab.new")`, then names it or tells the agent (e.g. `hc send`, checked for readiness, or puts the id in the task by creating without `task` and sending after ready). Alternatively have our mod call `tab.rename` itself. Decide this in the design.

### New dialog
- Use a dialog overlay mod: `openOverlay({mod, kind:"dialog", modal:true, width, height})` (herdr.d.ts:453-470); inputs via `InputState`/`Input` (worktree/main.js:141-149,335). Nothing is created until Start: staying local in the dialog state satisfies "space only created on start".
- Commands: `space.new {name?, folder?, tab?, argv?, task?, machine?, focus?}` and `tab.new {name?, space?, folder?, argv?, task?, focus?}` (herdr.d.ts:62-65; full args in `herdr-app commands`). `machine` is a name from `hc machine ls`, `""` is this computer; pass it explicitly so local/remote is never inferred. `argv` is the agent's `run` array, not a template name: `knownAgents({on: machine})` returns `{key, name, run, installed}` (herdr.d.ts:34-38; new-menu/main.js:67-74,86). `task` is the first message.
- Folder search: no folder-listing API. Local: `exec` (real user env; herdr.d.ts:10-14), `fs/promises` read (AGENTS.md:1494-1495), or `pickFolder` (local-only system picker, herdr.d.ts:40-42). Remote: `exec(cmd, args, {on: machine})` and `readTextFile(path, {on})` (herdr.d.ts:10-14,27-29). Follow worktree's remote-home lookup: `sh -c 'printf %s "$HOME"'` then PowerShell fallback (worktree/main.js:160-170). Get machines with `hc(["machine","ls","--json"])`, filtering `state === "connected"` and `!temporary` (picker/main.js:71-75). Search is ours: scan bounded depth (`find`/`ls` via shell) or cache; commands on remotes differ and `exec` rejects when unreachable. Design change: the mock's flat `DIRS` list and instant search need a real index/debounce.
- "Recently closed spaces": not in `spaces()` or any API. `view.json` has a `recent` array (AGENTS.md:90), but its entries hold only `{name, folder}` in the current file (no colour, machine, age) and it is app-internal. Closest: our mod records spaces that vanish from `spaces()` in `shared`/`localStorage` with name, folder, machine, colour, time.
- Colour: `space.new` has no colour argument. After `run("space.new", ...)`, diff `spaces()` before/after to find the new id and store its colour in `shared("space.colors")`; another space created concurrently could be mis-identified, so match by name/folder too. Tab name and space name go straight into the commands. `folder`/`machine` are not validated locally: an explicit invalid folder fails (toast, AGENTS.md:111-113), so validate or accept the error.

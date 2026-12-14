# Build plan

Agreed with the user on 2026-12-14. Phases go one at a time: build, check,
user tries it, commit.

## Decisions
- ⌘1 shows Inbox, ⌘2 shows Workspace. Tabs move to ⌘⌥1–9 (⌘⇧3/4 are
  macOS screenshot keys; ⌃1–9 already select spaces).
- The tab bar is a clone of `sheet-tabs` that we own (`hd-tabs`). Rejected:
  keeping Herdr's bar and dropping settling.
- The lead builds install, inbox and peek; DeepSeek delegates take the
  usage collector and folder search, reviewed and rerun by the lead.
- The lead may switch the user's Herdr window between layouts and open
  peeks while testing, and says so each time.
- One title bar mod (`hd-bar`, 38px, switch centred, ＋ New on the right)
  tops both layouts.

## Ground rules from Herdr (AGENTS.md "Layouts", "Mods")
- Herdr's own layouts and mods are read-only and replaced on every start.
  Everything here is a new personal file or a `mod.clone`/`layout.clone`.
- Every mod passes `herdr-app check <folder>` and is tried in the app.
- `ctrl-alt-shift-escape` always resets to `main` if a layout breaks.

## Files (all new, in `extras/herdr-app/`)
| Path | What |
|---|---|
| `layouts/inbox.json` | Inbox view: title bar, usage meters, inbox list |
| `layouts/workspace.json` | Workspace view: today's `main` structure plus our title bar and usage block |
| `mods/hd-bar/` | Title bar: Inbox/Workspace switch with needs-you count, ＋ New. In both layouts |
| `mods/hd-inbox/` | Inbox sections and state cards, sub-agents, ✕ confirm |
| `mods/hd-peek/` | Peek overlay bar: name, tool, space › tab, Next waiting, Open/Keep as tab, ✕ |
| `mods/hd-new/` | New dialog: folder search, tab.new / space.new, name, colour |
| `mods/hd-usage/` | Meters: wide (Inbox) and vertical (Workspace) from collector files |
| `mods/hd-tabs/` | Clone of `sheet-tabs`: right-click Rename/Settle/Close, "N settled" menu |
| `mods/hd-settle/` | Auto-settle rule, a 0-size block in both layouts (or folded into hd-bar) |
| `scripts/usage-collector` | Per machine: Claude SDK, codex app-server, agy, OpenCode Go endpoint; writes `~/.local/state/herdr/usage.json` |

## Install change (riskiest for the setup, do first)
`install.sh` links each top-level entry of `extras/herdr-app/` into
`~/.config/herdr-app/`. A `mods/` or `layouts/` folder would replace Herdr's
own folders. Change it to link per item:
- `extras/herdr-app/layouts/*.json` -> `~/.config/herdr-app/layouts/<file>`
- `extras/herdr-app/mods/<name>/` -> `~/.config/herdr-app/mods/<name>`
- top-level files as today.
Skillshare's `herdr-app` extra syncs the same folder; drop it so only
`install.sh` places Herdr files. Update `docs/setup/herdr.md` and
`docs/setup/skillshare.md`.

## Phases (each: build, `herdr-app check`, user tries it, commit)
1. Install change + empty `inbox` layout + `hd-bar` switching layouts. Proves symlinked layouts and mods load and hot-reload. **Riskiest assumption.**
2. `hd-inbox` cards from `agents()`/`terminals()`/`hc read`, folding, Open, ✕ + confirm, `setAgentOrder`.
3. `hd-peek`: our overlay (`openOverlay` with a terminal block + bar), Reply, sub-agent peek, Keep as tab, Next waiting.
4. Workspace: `layouts/workspace.json`, `hd-tabs` clone, auto-settle, ⌃⇧S, keys.
5. `hd-new`: folder search (local + `exec {on}`), tab.new/space.new, name, colour via `shared("space.colors")`, recent spaces kept by the mod, agents told to rename their tab.
6. Usage: collector script started with `hc run --keep`, `hd-usage` reading it with `readTextFile({on})`, OpenCode Go key from the user.

## Docs that change
- `docs/setup/herdr.md`: the two layouts, the mods, keys, how to switch back.
- `docs/setup/skillshare.md`: herdr-app no longer synced by skillshare.
- `docs/INDEX.md` if a page is added (e.g. `docs/herdr/usage-collector.md`).

## Out of scope
- Changing Herdr's shipped mods in place.
- Grok and Cursor usage (private endpoints only).
- Sticky headings, multi-line clamp (gpui-kit can't).
- Mobile/other Herdr clients.

## Assumptions (least sure first)
1. Herdr loads layouts and mod folders that are symlinks: **verified**. It does not hot-reload them while shown; switching layouts away and back picks up edits.
2. `terminal.peek`/our dialog overlay with a terminal block works while the Inbox layout (no tab block) is shown.
3. gpui-kit `Popup` anchors correctly for the ✕ confirm (else centred `confirm` dialog).
4. The Claude SDK usage call can run from a plain Node script on each machine.
5. A dialog overlay's terminal block takes the keyboard when opened.
6. `tab.settle` on the shown tab picks another tab.

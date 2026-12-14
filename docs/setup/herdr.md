# Herdr

## App files
`settings.json`, `keys.json` and `AGENTS.local.md` in `~/.config/herdr-app`
are links into `extras/herdr-app/`. Herdr writes through the links (tested
with zoom in and reset). Herdr's own files in that folder are rewritten on
every start: don't track them.

- Herdr watches the folder and recreates a missing file with defaults at
  once. Never move one aside to replace it; `install.sh` swaps by atomic
  rename.
- Herdr's emergency key reset moves `keys.json` aside, link included. Run
  `./install.sh` afterwards to relink it.
- Our layouts (`extras/herdr-app/layouts/*.json`) and mods
  (`extras/herdr-app/mods/<name>/`) are linked one by one into Herdr's
  `layouts/` and `mods/`, which also hold Herdr's own. Skillshare doesn't
  sync this folder. New ones need `./install.sh`.
- Herdr doesn't see edits behind a link. After saving a mod or layout, run
  `scripts/herdr-reload.sh`: it relinks our layouts (a layout reloads on a
  file event) and switches the shown layout away and back (mods restart).
- Check every mod with `herdr-app check <folder>`.

## Layouts and keys
- `inbox` and `workspace` are the redesign's two views
  (`features/herdr-redesign/`). `workspace` is a clone of Herdr's `main`
  with the `hd-bar` title bar on top. `main` is untouched.
- ⌘1 shows Inbox, ⌘2 Workspace. ⌘⌥1–9 select tabs, ⌃1–9 spaces.
- `ctrl-alt-shift-escape` always goes back to `main`.

## hc templates
`extras/hc-templates/` holds delegate roles. `deepseek-flash` runs OpenCode
on DeepSeek V4.1 Flash. Interactive OpenCode has no `--model` flag and the
shared OpenCode service ignores `OPENCODE_CONFIG_CONTENT`, so the template
pins the model with that variable plus `opencode --standalone` (a private
server per delegate).

## Terminal Herdr
The terminal app (`herdr`) and its agent integrations are not used. Its
integrations only act when `HERDR_ENV=1`, which the desktop app never sets;
they were uninstalled with `herdr integration uninstall <agent>`.

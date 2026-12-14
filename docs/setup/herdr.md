# Herdr

## App files
`settings.json`, `keys.json` and `AGENTS.local.md` in `~/.config/herdr-app`
are links into `extras/herdr-app/`. Herdr writes through the links (tested
with zoom in and reset). Everything else in that folder is Herdr's own and
is rewritten on every start: don't track it.

- Herdr watches the folder and recreates a missing file with defaults at
  once. Never move one aside to replace it; `install.sh` swaps by atomic
  rename.
- Herdr's emergency key reset moves `keys.json` aside, link included. Run
  `./install.sh` afterwards to relink it.
- Custom layouts or mods: clone the shipped one, move the clone into
  `extras/herdr-app/` (layouts under `layouts/`, mods under `mods/`), and
  re-run `install.sh`.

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

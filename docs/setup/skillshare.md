# Skillshare

[Skillshare](https://github.com/runkids/skillshare) (Homebrew `skillshare`)
syncs skills and "extras" (any folder or file) from this repo into each
agent's folders as symlinks. Global mode only; the config is
`config/skillshare.yaml`, linked from `~/.config/skillshare/config.yaml`.

## Quirks
- **It writes absolute paths.** Every CLI change rewrites the config with
  `/Users/<name>/...`. `scripts/normalize-config.sh` (run by `install.sh`
  and the pre-commit hook) turns them back into `~/...`.
- **It moves a top-level `rules/` folder** to `extras/rules/` on its own,
  even during `--dry-run`. That's why rules live in `extras/rules/`.
- **A file named `skillshare/config.yaml` inside a repo** makes it treat the
  repo as a project config. Don't create a `skillshare/` folder here.
- **It won't replace a real file** at a target ("local preserved"). That's
  why `install.sh` takes over Herdr's files itself, and Herdr's folder
  isn't a skillshare extra at all.
- **It merges, not concatenates.** It can't combine several rule files into
  one `AGENTS.md`; `scripts/build-agents-md.sh` does that.
- **The skill-budget warning for Claude** counts plugin skills it can't see
  accurately; trust `claude plugin details <plugin>` for plugin costs.
- **"Targets share skill folders"** for OpenCode is harmless: OpenCode reads
  several folders but de-duplicates skills by name. Check with
  `opencode api GET /api/skill`.

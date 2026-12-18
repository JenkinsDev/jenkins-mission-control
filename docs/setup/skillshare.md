# Skillshare

[Skillshare](https://github.com/runkids/skillshare) (Homebrew `skillshare`)
syncs skills and "extras" (any folder or file) from this repo into each
agent's folders as symlinks. Global mode only; the config is
`config/skillshare.yaml`, linked from `~/.config/skillshare/config.yaml`.

It also holds the MCP servers every agent gets (`mcp.servers` in the
config), currently the [kanban server](kanban.md). Add one with
`skillshare mcp add <name> --url <url> --target <agent>`.

Agent hooks are in the config's `hooks.entries`: the callouts Stop hook
for Claude Code, and the ask hook for Claude Code, Codex and Antigravity.
`skillshare sync` writes each one into the agent's own settings
(`~/.claude/settings.json`, `~/.codex/hooks.json`,
`~/.gemini/config/hooks.json`) and leaves the rest of that file alone. Add
one with `skillshare hooks add <name> --file <entry.yaml> -g`; an entry has
one binding per agent. The entry's command points at a script in
`extras/claude-hooks/` or `extras/agent-hooks/` through the
`~/.local/share/jenkins-mission-control` link.

Codex runs a hook only once it is trusted, and a changed hook needs trust
again. `skillshare hooks sync --trust -g` records it after showing the
commands.

## Quirks
- **It writes absolute paths.** Every CLI change rewrites the config with
  `/Users/<name>/...`. `scripts/normalize-config.sh` (run by `install.sh`
  and the pre-commit hook) turns them back into `~/...`.
- **`skillshare mcp add` and `skillshare hooks add` strip the blank lines** between the config's
  sections. Put them back before committing.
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

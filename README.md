# jenkins-mission-control

How I work: my agent workflow, Herdr setup, and Claude Code configuration,
tracked in git so every machine runs the same way.

- **Docs:** start at [docs/INDEX.md](docs/INDEX.md).
- **Install:** clone anywhere, then run `./install.sh`. Re-run it after
  every pull or edit. It links `~/.local/share/jenkins-mission-control` to
  the clone, links skillshare's config here, builds `build/AGENTS.md` from `extras/rules/`, and runs
  `skillshare sync --all`, which delivers rules and skills to Claude Code,
  Codex, OpenCode and Antigravity.

## Scope

In: Herdr app and herdr-core config, agent templates, personal Claude Code
rules, hooks and the docs that explain them.

Out: team-shared assets (those go through the sx vault), machine-specific
state, and anything Herdr or another tool writes itself.

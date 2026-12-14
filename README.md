# jenkins-mission-control

How I work: my agent workflow, Herdr setup, and Claude Code configuration,
tracked in git so every machine runs the same way.

- **Docs:** start at [docs/INDEX.md](docs/INDEX.md).
- **Install:** `install.sh` (not written yet) will symlink this repo's files
  into place (`~/.claude`, `~/.config/herdr-app`, `~/.config/herdr-core`).

## Scope

In: Herdr app and herdr-core config, agent templates, personal Claude Code
rules, hooks and the docs that explain them.

Out: team-shared assets (those go through the sx vault), machine-specific
state, and anything Herdr or another tool writes itself.

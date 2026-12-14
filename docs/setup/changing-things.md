# Changing things

Edit in the repo, run `./install.sh`, commit. Links mean the edit is live as
soon as it's saved; `install.sh` is needed for new files and for rules
(it rebuilds `build/AGENTS.md`).

- **Rule:** add or edit `extras/rules/<topic>.md`. Keep it short: it costs
  context in every session. If it's a procedure for a specific moment, make
  it a skill instead. No frontmatter needed; any frontmatter is stripped
  from `AGENTS.md`.
- **Skill:** add `skills/<name>/SKILL.md` with `name` and `description`
  frontmatter. The description decides when agents load it, so name the
  situations it's for.
- **hc template:** add `extras/hc-templates/<name>.md` with `name`,
  `description` and `command` frontmatter; the body is the standing brief.
  Check it with `hc templates`.
- **Herdr setting or key:** change it in the app or edit
  `extras/herdr-app/`; both are the same file.
- **New skillshare extra:** `skillshare extras init <name> -g --no-tui
  --source ~/.local/share/jenkins-mission-control/extras/<name> --target <dir>`.
  It writes into `config/skillshare.yaml`; the pre-commit hook makes the
  paths portable (the clone's real path becomes the `~/.local/share` link,
  then `$HOME` becomes `~`).

All writing in the repo follows the writing rule: plain sentences, no
LLM-isms, no em-dashes.

# Jenkins Mission Control

My agent setup, kept in git so every machine works the same way. It holds the
rules and skills my coding agents follow, the templates I use to start
helper agents, and my Herdr app: its layouts, mods, theme and keys.

Start with the [docs index](docs/INDEX.md).

## What's in it

- **Rules** (`extras/rules/`): short standing instructions on planning,
  safety, writing, delegation and when work counts as done. Claude Code reads
  them as a folder. Codex, OpenCode and Antigravity get them joined into one
  file, `build/AGENTS.md`.
- **Skills** (`skills/`): procedures an agent loads when it needs them, such
  as planning a change with me, exploring a design in rounds, or briefing
  delegates.
- **hc templates** (`extras/hc-templates/`): named agents that `hc run` can
  start, like the cheap DeepSeek implementer.
- **Herdr app** (`extras/herdr-app/`): two views with their own mods. Inbox
  shows every agent as a card grouped by what it needs from me, with plan
  usage across the top. Workspace is the terminal view, with spaces as cards
  holding their agents. Both use the Indigo theme.
- **Usage collector** (`extras/herdr-usage/`): reads what's left on each
  subscription (Claude, Codex, Antigravity, OpenCode Go) through each tool's
  own documented interface, for the usage meters.

## Install

1. Clone the repo anywhere.
2. Install the agents you use and Herdr, and start Herdr once.
3. Run `./install.sh`. It links `~/.local/share/jenkins-mission-control` to
   the clone, links the config files into place, builds `build/AGENTS.md`,
   and runs `skillshare sync`, which delivers rules and skills to every
   agent. Anything it replaces is backed up next to the original first.
4. For the usage meters, run `npm install` in `extras/herdr-usage`.

Run `./install.sh` again after every pull, after moving the clone, and after
adding a rule, skill or Herdr file. The [new machine guide](docs/setup/new-machine.md)
covers the settings that stay manual.

## Where things go

Each app's config goes where that app reads it: skillshare's under
`$XDG_CONFIG_HOME`, Herdr's under `$HERDR_APP_HOME`, and both default to
`~/.config`. Usage data is written to `~/.local/state/herdr/usage.json`. The
[setup overview](docs/setup/overview.md) lists every file and where it lands.

## Scope

This repo holds my personal setup: Herdr and herdr-core config, agent
templates, rules and skills for my coding agents, and the docs that explain them.
Team-shared assets go through the sx vault instead. Machine-specific state and
files that Herdr or another tool writes for itself stay out.

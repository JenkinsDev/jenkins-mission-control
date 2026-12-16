# Jenkins Mission Control

My setup for Claude Code, Codex, OpenCode, Antigravity and Herdr. The
[docs index](docs/INDEX.md) explains how it all fits together.

## What's in it

- **Rules** (`extras/rules/`): short standing instructions on planning,
  safety, writing, delegation and when work counts as done. Claude Code reads
  them as a folder. Codex, OpenCode and Antigravity get them joined into one
  file, `build/AGENTS.md`.
- **Skills** (`skills/`): procedures an agent loads when it needs them, such
  as planning a change with me, exploring a design in rounds, or briefing
  delegates.
- **hc templates** (`extras/hc-templates/`): named agents that `hc run` can
  start, like the cheap DeepSeek implementer and an Opus delegate.
- **Herdr app** (`extras/herdr-app/`): three views with their own mods. Inbox
  shows every agent as a card grouped by what it needs from me, with plan
  usage across the top. Workspace is the terminal view, with spaces as cards
  holding their agents. Kanban is a board per project. All three use the
  Indigo theme.
- **Kanban server** (`extras/kanban/`): a local server that stores the
  boards in SQLite and gives every agent the same cards through MCP. An
  agent can be started from a card.
- **Usage collector** (`extras/herdr-usage/`): reads what's left on each
  subscription (Claude, Codex, Antigravity, OpenCode Go) through each tool's
  own documented interface, for the usage meters.

## Install

1. Clone the repo anywhere.
2. Install the agents you use and Herdr, and start Herdr once.
3. Run `./install.sh`. It links `~/.local/share/jenkins-mission-control` to
   the clone, links the config files into place, installs the usage
   collector's packages (needs Node 20+) and the phone bridge (needs Node 24+), builds `build/AGENTS.md`, and runs
   `skillshare sync`, which delivers rules and skills to every agent.
   Anything it replaces is backed up next to the original first.

Run `./install.sh` again after every pull, after moving the clone, and after
adding a rule, skill or Herdr file. The [new machine guide](docs/setup/new-machine.md)
covers the settings that stay manual.

## Where things go

Each app's config goes where that app reads it: skillshare's under
`$XDG_CONFIG_HOME`, Herdr's under `$HERDR_APP_HOME`, and both default to
`~/.config`. Usage data is written to `~/.local/state/herdr/usage.json`. The
[setup overview](docs/setup/overview.md) lists every file and where it lands.

## Scope

Machine-specific state and files that Herdr or another tool writes for
itself don't belong here.

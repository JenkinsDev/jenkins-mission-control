# Overview

The repo is the single source for how agents work on this machine. Agents
read it through symlinks; nothing is copied.

| Repo path | What it is | Where agents read it |
|---|---|---|
| `extras/rules/*.md` | Always-on rules | Claude: `~/.claude/rules/` (one link per file) |
| `build/AGENTS.md` | All rules in one file, generated | Codex `~/.codex/AGENTS.md`, OpenCode `~/.config/opencode/AGENTS.md`, Antigravity `~/.gemini/AGENTS.md` |
| `skills/<name>/SKILL.md` | Skills, loaded when needed | Claude `~/.claude/skills/`, Codex `~/.agents/skills/`, OpenCode `~/.config/opencode/skills/`, Antigravity `~/.gemini/config/skills/` |
| `extras/hc-templates/*.md` | Delegate roles for `hc run` | `~/.config/herdr-core/templates/` |
| `extras/claude-hooks/*.mjs` | Hook scripts for Claude Code | Run from the repo. The `hooks` section of `config/skillshare.yaml` registers them in `~/.claude/settings.json` |
| `extras/herdr-app/*` | Herdr app settings, keys, local notes | `~/.config/herdr-app/` |
| `extras/kanban/` | Kanban server, started by Herdr | MCP at `http://127.0.0.1:4317/mcp`, written into each agent's config by skillshare |
| `extras/bridge/` | Server for the phone app, a login service | `http://127.0.0.1:4318`, and the phone through Tailscale Serve |
| `extras/mobile/` | Android app | Built to an APK and installed on the phone, see [mobile.md](mobile.md) |
| `config/skillshare.yaml` | Skillshare's config | `~/.config/skillshare/config.yaml` |

`install.sh` ties it together: it links the skillshare config and the Herdr
files, builds `build/AGENTS.md` from `extras/rules/`, and runs
`skillshare sync --all`, which also writes the hooks. It is safe to re-run and is the one command to run
after any pull or edit.

## Rules vs skills
Rules are loaded into every session of every agent, so they hold only what
must always apply (about 2K tokens in total). Procedures used at specific
moments are skills: only their one-line description stays in context until
an agent loads one.

## Hooks
`extras/claude-hooks/callouts-stop.mjs` is a Stop hook for Claude Code. When
a lead agent in Herdr ends a long turn, or a turn whose last message names
a decision, and it posted no callout in that turn, the hook holds the turn
open once and asks it to check the [callouts rule](../../extras/rules/callouts.md).
It stays silent for delegates, outside Herdr and when the kanban server
doesn't answer. It uses no model. A session picks the hook up when it
starts. Set `CALLOUTS_HOOK_LOG` to a file path to see why it stayed silent.
Codex and OpenCode have no hook and rely on the rule.

## Other folders
- `scripts/`: `build-agents-md.sh`, `normalize-config.sh`.
- `.githooks/pre-commit`: rewrites home paths in the skillshare config to `~`.
- `features/`: live work on this repo. `docs/decisions/`: dated records.

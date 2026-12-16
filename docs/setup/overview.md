# Overview

The repo is the single source for how agents work on this machine. Agents
read it through symlinks; nothing is copied.

| Repo path | What it is | Where agents read it |
|---|---|---|
| `extras/rules/*.md` | Always-on rules | Claude: `~/.claude/rules/` (one link per file) |
| `build/AGENTS.md` | All rules in one file, generated | Codex `~/.codex/AGENTS.md`, OpenCode `~/.config/opencode/AGENTS.md`, Antigravity `~/.gemini/AGENTS.md` |
| `skills/<name>/SKILL.md` | Skills, loaded when needed | Claude `~/.claude/skills/`, Codex `~/.agents/skills/`, OpenCode `~/.config/opencode/skills/`, Antigravity `~/.gemini/config/skills/` |
| `extras/hc-templates/*.md` | Delegate roles for `hc run` | `~/.config/herdr-core/templates/` |
| `extras/herdr-app/*` | Herdr app settings, keys, local notes | `~/.config/herdr-app/` |
| `extras/kanban/` | Kanban server, started by Herdr | MCP at `http://127.0.0.1:4317/mcp`, written into each agent's config by skillshare |
| `extras/bridge/` | Server for the phone app, a login service | `http://127.0.0.1:4318`, and the phone through Tailscale Serve |
| `extras/mobile/` | Android app | Built to an APK and installed on the phone, see [mobile.md](mobile.md) |
| `config/skillshare.yaml` | Skillshare's config | `~/.config/skillshare/config.yaml` |

`install.sh` ties it together: it links the skillshare config and the Herdr
files, builds `build/AGENTS.md` from `extras/rules/`, and runs
`skillshare sync --all`. It is safe to re-run and is the one command to run
after any pull or edit.

## Rules vs skills
Rules are loaded into every session of every agent, so they hold only what
must always apply (about 2K tokens in total). Procedures used at specific
moments are skills: only their one-line description stays in context until
an agent loads one.

## Other folders
- `scripts/`: `build-agents-md.sh`, `normalize-config.sh`.
- `.githooks/pre-commit`: rewrites home paths in the skillshare config to `~`.
- `features/`: live work on this repo. `docs/decisions/`: dated records.

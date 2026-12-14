# 2026-12-14 Rules audit: removals and rulings

## Removed
- **Claude Pilot** (v6.7.0, trial expired, never actually used): `~/.pilot`,
  `~/.claude/pilot`, its 16 rules, 7 commands (`/spec*`, `/learn`, `/sync`,
  `/vault`), the `source-command-*` skill copies, and shell aliases.
  Backup: `~/.local/share/pilot-removed-2026-12-14/`.
- **claude-kit** (never actually used): tool, Homebrew symlink, `claude-kit.md`,
  `learned-global.md`, and its SessionStart hook.
  Backup: `~/.local/share/claude-kit-removed-2026-12-14/`.

Pilot's `testing.md`/`playwright-cli.md` made agent browser E2E mandatory; this
contradicted corrections given in 12 projects ("I test stuff - you don't").

## Evidence base
How-I-work rules are drawn from the feedback memories agents saved across
projects (247 files, 26 projects, synthesised 2026-12-14), not from third-party
frameworks. Themes are ranked by distinct projects; vega-omega counts once.

## Rulings on conflicts
| Topic | Ruling |
|---|---|
| Git and deploys | Agents may commit locally. Pushes and deploys need approval unless a project's own instructions grant them. |
| Sub-agents and models | Depends on the job; the user usually asks for agents and steers the model. Cheap delegates (DeepSeek, Sonnet) for grunt work, Opus when needed, Antigravity + Gemini when available. Never nested. Keep these rules thin: they will change as models do. |
| File size | ~300 lines is a soft guide worth mentioning in review, never a reason on its own to split a cohesive file. |
| Test runs | Delegates run targeted tests. The lead runs the full suite once before calling work done, unless other agents' containers or DB are in use; then ask. |

## Skills audit
| Old team skill | Outcome |
|---|---|
| plan-and-grill, feature-development-flow, scrutinize-implementation | Refined into `skills/` |
| module-documentation-for-llms | Refined as `module-docs`: for people and agents, `AGENTS.md` with `CLAUDE.md` symlinked |
| theory-testing | Refined into `skills/` |
| long-term-memory, code-analysis-and-change-planning, team-logic-dissemination-to-stakeholder, react-native-design-implementation | Dropped |

The `enhanced-development-plugins` plugins are disabled in Claude Code.

## Other cleanup
- Removed the 5 personal sub-agents in `~/.claude/agents` (from Aug 2025).
- Removed 23 Cloudflare skills from `~/.claude/skills` and
  `~/.config/opencode/skills`, plus duplicate RevenueCat and frontend-design
  installs, to bring Claude's skill listing back toward its budget.
- RevenueCat is per-project: enable it inside a project that uses it with
  `claude plugin enable revenuecat@claude-plugins-official --scope project`.
  Amplitude and Figma stay global.
- Backups: `~/.local/share/agent-config-backup-2026-12-14/`.

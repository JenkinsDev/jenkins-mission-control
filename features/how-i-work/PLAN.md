# How I work

## Goal
One repo that defines how my agents work, delivered to Claude Code,
Codex, OpenCode and Antigravity on every machine.

## Approach
- Rules come from evidence: corrections the user gave and approaches they
  confirmed (feedback memories), not third-party frameworks.
- Rules live in `extras/rules/`, skills in `skills/`; skillshare delivers them.
  `install.sh` builds `AGENTS.md` for the single-file agents.
- Thin rules where things change fast (models, agent counts).
- Team skills get refined here; the old plugins in
  `automated-development-plugin` get disabled once replaced.

## Status
IN PROGRESS

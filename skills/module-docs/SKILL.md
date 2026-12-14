---
name: module-docs
description: Keep a short doc inside a complex module or directory that explains what it does and what to watch out for, for people and agents alike. Use when working in a complex or unfamiliar module, after changing how a module works, or when the user asks for module docs.
---

# Module docs

A complex module gets a doc next to its code, written for whoever works in
it next: a person or an agent.

## Where
- `AGENTS.md` in the module's folder is the doc. Codex, OpenCode and
  Antigravity read it when working there.
- `CLAUDE.md` beside it is a symlink to `AGENTS.md`, so Claude Code reads
  the same text (`ln -s AGENTS.md CLAUDE.md`).
- System-level material (how modules fit together, setup, integrations)
  belongs in `docs/`. The module doc links there instead of repeating it.

## What goes in
- What the module does and why it exists, in plain words.
- Its entry points and the main flow through it.
- Contracts other code relies on: inputs, outputs, invariants.
- Gotchas: the things someone would get wrong without being told.
- How to test it.

## What stays out
- No changelog or history of edits. Git has that.
- No plans or not-built lists. Those live in `features/`.
- Nothing a reader can see at a glance from the code itself.

Keep it short and current. Update it in the same change that makes it
untrue.

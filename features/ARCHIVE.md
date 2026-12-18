# Archive

Feature folders that were closed out. Each line says how it ended, where its
lasting facts went, and how to get the folder back.

- kanban-agents (2026-12-18): start_card, finish_card, create_cards and short
  markdown replies made it easy for agents to keep their cards up to date.
  Docs: docs/setup/kanban.md. Restore: git show 5ee3055:features/kanban-agents/PLAN.md
- kanban-views (2026-12-18): Kanban has Board, Priority and Dependencies
  views, with priorities, links and done columns on the server.
  Docs: docs/setup/kanban.md, docs/setup/herdr.md. Restore: git show 5ee3055:features/kanban-views/PLAN.md
- how-i-work (2026-12-18): this repo delivers the rules, skills and hc
  templates to every agent on every machine.
  Docs: docs/setup/overview.md, docs/decisions/2026-12-14-rules-audit.md.
  Restore: git show 5ee3055:features/how-i-work/PLAN.md
- ask-via-callouts (2026-12-18): a PreToolUse hook turns a lead's native
  question into decision callouts in Claude, Codex and Antigravity, sends a
  delegate's to its lead, and OpenCode's question tool is switched off;
  decisions gained multi-select on the desktop and phone.
  Docs: docs/decisions/2026-12-18-questions-through-callouts.md.
  Restore: git show 33d1db7:features/ask-via-callouts/PLAN.md

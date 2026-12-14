# Planning

- Size the work first. Small and obvious: just do it. A few files with a
  clear scope: keep a task list. Large, risky or architectural: agree the
  approach with the user before starting.
- Big or hard-to-reverse changes go through the plan-and-grill skill before
  any code.
- Non-trivial work gets a feature folder (feature-development-flow skill):
  `features/<slug>/PLAN.md`, `TODO.md` and `notes/`, inside the repo. Never
  in `~/.claude/plans` or a temp folder. Tick TODO items the moment they're
  done.
- Never drop a request. If the user asks for something mid-task, add it to
  the TODO or task list right away, then carry on.

## Docs
- `docs/` holds present-tense facts about what exists. `features/` holds
  plans, TODOs and open questions. Link between them; don't copy. Register
  every new page in the docs index.
- Project knowledge goes in the repo (docs, project rules), not only in an
  agent's private memory.

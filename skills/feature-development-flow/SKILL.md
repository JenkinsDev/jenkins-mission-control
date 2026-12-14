---
name: feature-development-flow
description: Keep a feature's plan, checklist and notes as markdown in ./features/<slug>/ so the work survives the conversation and can be resumed and audited, then close it out into docs when it's done or stale. Use when starting non-trivial work, when a plan from plan-and-grill is agreed, when a feature is finished or abandoned, or when the user mentions a feature folder, TODO files or writing the plan down.
---

# Feature development flow

The conversation is temporary; these files are the memory. The user reads
them mid-session to see what's done and what's left.

## Layout
```
features/<slug>/
  PLAN.md     goal, approach, decisions, scope, status
  TODO.md     the live checklist
  notes/      one file per topic: specs, findings, gotchas, dead ends
```
`<slug>` is short kebab-case (`oauth-migration`).

For a large plan, split the checklist into `todos/**/*.md`, grouped by
milestone or area and nested as deep as it needs. `TODO.md` then becomes a
short index: one line per todos file with its status, so there is still
one place to see overall progress.

## PLAN.md
```
# <Feature name>
## Goal       the problem and why it matters, not just the solution
## Approach   how we'll build it
## Decisions  each decision, the alternatives rejected, and why
## Scope      in scope / out of scope
## Docs       the docs/ pages this feature creates or changes
## Status     PENDING | IN PROGRESS | COMPLETE
```
Change PLAN.md only when the approach changes.

## TODO.md
```
- [x] Done task (docs: docs/billing.md)
- [ ] Pending task (docs: docs/api/webhooks.md)
- [ ] Pending task (blocked: reason)
```
Each item names the docs it updates. An item isn't done until its docs are.

## docs/ vs features/
`docs/` is present-tense fact about what exists: how it works today. No
roadmaps, "comes later" or not-built lists there. `features/` holds plans,
decisions, open questions and what's left. Link between them; never copy.

## Workflow
1. Create the folder from the agreed plan (plan-and-grill), with PLAN.md
   and TODO.md.
2. For each item that is more than trivial, write its spec in `notes/`
   before building it.
3. Build it following the building and done rules. Hand cleanly split
   items to delegates with the delegating skill.
4. Tick the item the moment it's done, docs included. Add new items as
   they're found.
5. Capture anything non-obvious in `notes/` when it happens.
6. At milestones, distill: prune stale items, fold lasting conclusions
   into PLAN.md and `docs/`.

## Close out
`features/` holds only live work. When a feature is COMPLETE, or stale with
no work planned, propose closing it out, then do it with the user:

1. Propose what moves into `docs/**/*.md`: lasting facts about how it works,
   decisions worth keeping with their reasons, and gotchas. Keep it concise.
   Not the story of how it was built. The user approves before I write it.
2. Write those docs and register new pages in the docs index.
3. Anything still wanted but not built becomes a new, smaller feature.
   Otherwise it's dropped.
4. Note the current commit (`git rev-parse --short HEAD`), delete
   `features/<slug>/`, and add one line to `features/ARCHIVE.md`:
   ```
   - <slug> (YYYY-MM-DD): <one-sentence outcome, or why it stopped>.
     Docs: docs/<page>.md. Restore: git show <hash>:features/<slug>/PLAN.md
   ```

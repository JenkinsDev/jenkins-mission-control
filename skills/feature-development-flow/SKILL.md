---
name: feature-development-flow
description: Keep a feature's plan, checklist and notes as markdown in ./features/<slug>/ so the work survives the conversation and can be resumed and audited. Use when starting non-trivial work, when a plan from plan-and-grill is agreed, or when the user mentions a feature folder, TODO files or writing the plan down.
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

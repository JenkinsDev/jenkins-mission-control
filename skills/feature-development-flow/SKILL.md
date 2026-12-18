---
name: feature-development-flow
description: Keep a feature's plan, decisions and notes as markdown in ./features/<slug>/ and its work items as kanban cards, so the work survives the conversation and can be resumed and audited, then close it out into docs when it's done or stale. Use when starting non-trivial work, when a plan from plan-and-grill is agreed, when resuming work in a repo that has a features/ folder, when a feature is finished or abandoned, or when the user mentions a feature folder, TODO files or writing the plan down.
---

# Feature development flow

The conversation is temporary. The feature folder keeps the reasons: the
goal, decisions, specs and findings. Kanban cards keep the status: what's
left, who's on it and what's done. The user sees cards on the desktop and the
phone, and reads the folder when they want the why.

## Layout
```
features/<slug>/
  PLAN.md     now, goal, approach, decisions, scope, cards, docs, status
  TODO.md     small steps that aren't worth a card
  notes/      one file per topic: specs, findings, gotchas, dead ends
```
`<slug>` is short kebab-case (`oauth-migration`).

## Check the folders first
When starting or resuming work in a repo with a `features/` folder, run
`node <this skill's folder>/status.mjs` from the repo. It reports each folder
as active, done or stale, from its checklists, its git history and its
cards. Propose a close-out for any folder it reports as done or stale. Run it
again at milestones.

## PLAN.md
```
# <Feature name>
## Now        two to five lines: where it stands and the next step
## Goal       the problem and why it matters, not just the solution
## Approach   how we'll build it
## Decisions  each decision, the alternatives rejected, and why
## Scope      in scope / out of scope
## Cards      the card ids for this feature, one per line, or "None"
## Docs       the docs/ pages this feature creates or changes
## Status     PENDING | IN PROGRESS | COMPLETE
```
Rewrite `## Now` whenever the state changes, and don't let it grow into a
log. Change the rest only when the approach changes.

## Cards
If the project has a kanban board, each work item that someone will track
across sessions, hand to a delegate, or look at from the phone is a card.
- List the card under `## Cards` in PLAN.md.
- End the card's description with a line naming the folder and its spec:
  `Feature: features/<slug>/ (spec: notes/<topic>.md)`.
- Don't repeat cards in TODO.md. A card's notes and `finish_card` record how
  it went.

If the project has no board, the work items go in TODO.md.

## TODO.md
```
- [ ] Pending step (docs: docs/api/webhooks.md)
- [ ] Pending step (blocked: reason)
- [x] Done step (docs: docs/billing.md)
```
One short line per step. Each step names the docs it updates, and it isn't
done until its docs are. At each milestone, delete the ticked steps; git
keeps them. A TODO.md that keeps growing should be split into cards.

## Notes
Each note has a lifespan.
- **Spec** for a card or step: delete it once that work is done and
  reviewed.
- **Finding, gotcha or dead end:** keep it until close-out, then fold what
  lasts into `docs/`.
- **How the system works today**, such as a contract or an API: write it in
  `docs/` from the start and link to it.
- **Design rounds:** keep the chosen round and the latest one. Delete the
  rest, and note in PLAN.md the commit that still has them.

## docs/ vs features/
`docs/` is present-tense fact about what exists: how it works today. No
roadmaps, "comes later" or not-built lists there. `features/` holds plans,
decisions, open questions and what's left. Link between them; never copy.

## Workflow
1. Create the folder from the agreed plan (plan-and-grill), with PLAN.md,
   and create cards for the work items.
2. For each item that is more than trivial, write its spec in `notes/`
   before building it.
3. Build it following the building and done rules. Hand cleanly split
   items to delegates with the delegating skill.
4. Finish each card, or tick each step, the moment it's done, docs
   included. Add new cards or steps as they're found, and rewrite
   `## Now`.
5. Capture anything non-obvious in `notes/` when it happens.
6. At milestones, run the status script, prune ticked steps and finished
   specs, and fold lasting conclusions into PLAN.md and `docs/`.

## Close out
`features/` holds only live work. When the status script reports a folder
as done or stale, propose closing it out, then do it with the user:

1. Propose what moves into `docs/**/*.md`: lasting facts about how it works,
   decisions worth keeping with their reasons, and gotchas. Keep it concise.
   Not the story of how it was built. The user approves before I write it.
2. Write those docs and register new pages in the docs index.
3. Anything still wanted but not built becomes a card, or a new, smaller
   feature. Otherwise it's dropped.
4. Note the current commit (`git rev-parse --short HEAD`), delete
   `features/<slug>/`, and add one line to `features/ARCHIVE.md`:
   ```
   - <slug> (YYYY-MM-DD): <one-sentence outcome, or why it stopped>.
     Docs: docs/<page>.md. Restore: git show <hash>:features/<slug>/PLAN.md
   ```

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
  PLAN.md     now, goal, approach, decisions, scope, docs, status
  TODO.md     small steps that aren't worth a card
  notes/      one file per topic: specs, findings, gotchas, dead ends
```
`<slug>` is short kebab-case (`oauth-migration`).

## PLAN.md
```
# <Feature name>
## Now        two to five lines: where it stands and the next step
## Goal       the problem and why it matters, not just the solution
## Approach   how we'll build it
## Decisions  each decision, the alternatives rejected, and why
## Scope      in scope / out of scope
## Docs       the docs/ pages this feature creates or changes
## Status     PENDING | IN PROGRESS | COMPLETE
```
Rewrite `## Now` whenever the state changes, and don't let it grow into a
log. Change the rest only when the approach changes.

## Cards and the feature record
If the project has a kanban board, each work item that someone will track
across sessions, hand to a delegate, or look at from the phone is a card.
- When you make the folder, record it on the board with `create_feature`,
  using the folder name as the slug.
- Give each card the feature with `features` on `create_card` or
  `create_cards`, or with `set_card_features`. A card can be in several
  features. The board is the only link: don't list cards in PLAN.md or
  repeat them in TODO.md, because two lists drift apart.
- Say in the card's description which spec it follows
  (`spec: notes/<topic>.md`).
- Give a card its steps and checks as `items` when you create it: a `todo`
  for a step, a `check` for something you will verify, and a `human_check`
  for something only the user can verify, such as how a screen looks. Tick
  each one with `check_item` as you go. `finish_card` is refused while any
  item is open. When only the user's checks are left, add a note on what to
  look at, post a callout on the card with `post_callout` and release the
  card.
- A card's notes and `finish_card` record how it went.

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
- **Design rounds:** keep the chosen round and the latest one. Commit the
  rest before deleting them, and note in PLAN.md the commit that still has
  them.

## docs/ vs features/
`docs/` is present-tense fact about what exists: how it works today. No
roadmaps, "comes later" or not-built lists there. `features/` holds plans,
decisions, open questions and what's left. Link between them; never copy.

## Workflow
1. Create the folder from the agreed plan (plan-and-grill), with PLAN.md,
   record it with `create_feature`, and create its cards.
2. For each item that is more than trivial, write its spec in `notes/`
   before building it.
3. Build it following the building and done rules. Hand cleanly split
   items to delegates with the delegating skill.
4. Finish each card, or tick each step, the moment it's done, docs
   included. Add new cards or steps as they're found, and rewrite
   `## Now`.
5. Capture anything non-obvious in `notes/` when it happens.
6. At milestones, prune ticked steps and finished specs, and fold lasting
   conclusions into PLAN.md and `docs/`.

## Close out
`features/` holds only live work. When `finish_card` says a feature's last
card is done, when its last TODO step is done, or when the board shows it as
stale with no work planned, propose closing it out, then do it with the
user:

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
5. Archive the feature on the board with `archive_feature`.

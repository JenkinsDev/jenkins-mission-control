# Feature flow: folders for context, cards for status

## Now
The skill, the status script and its docs page are done, and kanban-agents,
kanban-views and how-i-work are closed out into features/ARCHIVE.md, and
the kanban and phone contracts now live in docs/contracts/. Next: explore the
`feature` field on cards with David.

## Goal
Feature folders keep context between sessions, but they don't get cleaned up.
After four days there are nine folders, none has been closed out, and
`features/ARCHIVE.md` has never existed. Two folders with nothing left to do
still say IN PROGRESS. TODO.md files fill up with long ticked items that
repeat git history and card notes, so an agent resuming work reads a
changelog to find what's left. Kanban and TODO.md both track what's left and
what's done, so finished work is recorded twice.

## Approach
Each tool keeps what it's good at.

- **Cards** hold the status of work a person tracks: what's left, who's on
  it, what's done. People see them on the desktop and the phone.
- **Feature folders** hold the reasons: goal, decisions, specs, findings.
  PLAN.md starts with a short `## Now` section that gets rewritten, and lists
  its cards under `## Cards`. Each card's description names its folder.
- **TODO.md** keeps only small steps that aren't worth a card, and ticked
  items are pruned at milestones.
- **A status script** reads each folder, its git history and its cards, and
  says whether it is active, done or stale. The skill tells agents to run it,
  and to propose a close-out for done and stale folders.
- **Notes have a lifespan.** A spec is deleted once its card is done. A
  finding is folded into `docs/` at close-out. Anything that describes how
  the system works today belongs in `docs/` from the start. For design
  rounds, keep the chosen one and the latest one.

## Decisions
- Cards stay the only place for item status. A TODO.md that mirrors cards
  was rejected because the two drift apart.
- Folder and card link by text for now: `## Cards` in PLAN.md and a
  `Feature:` line in the card description. A `feature` field on cards would
  let Herdr and the phone group by feature, but it changes the kanban schema
  and both interfaces, so it's left for later.
- Status is worked out by the script and not trusted from PLAN.md alone,
  because the written status drifts.
- The script lives with the skill so it works in every repo that uses the
  skill.

## Scope
In: the skill, the status script and its tests, closing out the folders that
are finished, a docs page for the flow.
Out: kanban schema changes, Herdr and phone views of features, session-start
hooks (another agent owns the hooks now).

## Cards
None. This work is small enough for TODO.md.

## Docs
- `skills/feature-development-flow/SKILL.md`
- `docs/setup/feature-flow.md` (new): what the status script reports and how

## Status
IN PROGRESS

# Feature flow: folders for context, cards for status

## Now
Phase 2 is agreed: feature records on the board, built all at once on the
server, the MCP tools, the desktop and the phone. The spec is
notes/feature-records.md and the look is design/features-r2.html, version 3.
Next: build it from the cards.

## Goal
Feature folders keep context between sessions, but they don't get cleaned up.
Folders with nothing left to do stayed open, TODO.md files turned into
changelogs, and kanban and TODO.md both tracked what was done. Linking cards
to folders with hand-written lists drifts. A script that agents have to
remember to run doesn't get run, and delegates shouldn't run it at all.

## Approach
- **Cards** hold the status of work a person tracks. **Feature folders**
  hold the reasons. PLAN.md starts with a short `## Now` that gets rewritten.
- **Phase 2: features as records on the board.** Each project has a list of
  features, each with its folder slug, a title and an archived flag. A card
  links to any number of features. The server can then answer which cards a
  feature has, `finish_card` can say when a feature's last card is done, and
  Herdr and the phone can show features, including the stale ones. The
  design goes through plan-and-grill before any code.
- Until phase 2 ships, a card's description ends with a `Feature:` line and
  PLAN.md lists no cards, so there is only one place to keep up.

## Decisions
- Cards stay the only place for item status. A TODO.md that mirrors cards
  was rejected because the two drift apart.
- **Features are records with real links to cards** (David, 2026-12-18,
  decision #101). A plain text field was rejected because a typo makes a
  second feature.
- **A card can belong to several features** (David, 2026-12-18).
- **No status script for now** (David, 2026-12-18). Agents forget to run it,
  and delegates shouldn't run it. Close-outs should come from events, such as
  the last card being finished, and from the views. The script is kept in
  git: `git show d5533c4:skills/feature-development-flow/status.mjs`.
- `## Cards` in PLAN.md was dropped with the script, because a list on both
  sides drifts.

## Scope
Phase 1 (done): the skill, close-outs of finished folders, contracts in docs.
Phase 2: feature records, card links, the `finish_card` prompt, and the
views on desktop and phone. Its detailed scope is settled in plan-and-grill.

## Docs
- `skills/feature-development-flow/SKILL.md`
- Phase 2: `docs/contracts/kanban.md`, `docs/setup/kanban.md`,
  `docs/setup/herdr.md`, `docs/setup/mobile.md`

## Status
IN PROGRESS

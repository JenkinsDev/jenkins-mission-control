# Feature flow

The `feature-development-flow` skill keeps each piece of work in two places.
Its kanban cards say what's left and who's on it. Its folder in
`features/<slug>/` says why: the plan, decisions, specs and findings. The
skill itself explains the layout and the close-out.

## Status script
`skills/feature-development-flow/status.mjs` reports on every folder in a
repo's `features/`. Agents run it when they start or resume work and at
milestones.

```sh
node ~/.claude/skills/feature-development-flow/status.mjs [repo-dir] [--days N] [--json]
```

For each folder it reads:
- the first word under `## Status` in PLAN.md,
- the open and ticked `- [ ]` lines in every markdown file of the folder,
- the card ids under `## Cards` in PLAN.md, and nowhere else, since ids in
  other sections are often examples,
- the last commit that touched the folder, or now if it has uncommitted
  changes,
- each card's column and `updated_at` from the kanban server, with GET
  requests only. It uses port 4317 or `MC_KANBAN_PORT`.

A folder is **done** when PLAN.md says COMPLETE, or when nothing is open
and every listed card is in a done column or archived. It is **stale** when
it isn't done and nothing in the folder or its cards has changed for 7 days
(`--days` changes that). Every other folder is **active**. The script also
warns about a missing `## Status`, a status that disagrees with what's left,
and listed cards that don't exist. It ends by naming the folders to close
out.

When the kanban server doesn't answer, the script says so on stderr and
leaves card state out. A folder with cards is then never reported as done.

## Tests
```sh
node --test skills/feature-development-flow/status.test.mjs
```
They cover the parsing and the verdict, not the git or kanban calls.

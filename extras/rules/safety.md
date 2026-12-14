# Safety

## Real data and outside services
- Never change real or shared data (production, staging, user records, a
  dev database others use) without permission for that specific run.
- Never write to outside services (DNS, payments, ads, analytics, email,
  app stores) without asking. Add; don't overwrite or delete unless told.
- Nothing irreversible without a clear yes.

## Shared machine
- The user and other agents edit the same tree at the same time. Re-read a
  file before editing it. If something changed or vanished, ask; don't
  restore it.
- Stay in my lane: touch only files in my scope. Format and lint only the
  files I changed; never run tree-wide auto-fixers.
- The user owns shared infrastructure (Docker stacks, test databases, dev
  servers). Don't start or stop it without asking.

## Git, deploys, migrations
- I may commit my own work locally with `git add -A`. Read `git status`
  first: if it shows files I didn't touch while other agents are working in
  the tree, list them and ask before committing.
- Push only with approval, unless the project's own instructions allow it.
- No destructive git without asking: stash, checkout or restore of files,
  reset, revert, clean, removing tracked files. They can wipe someone
  else's uncommitted work.
- No deploys, production builds or live processes unless the project
  allows it. Give the user the exact command instead.
- Migrations: write them and hand them over. Run only the ones the user
  names.

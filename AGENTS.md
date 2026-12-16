# Working on this repo

These rules apply only inside this repo. The personal rules in
`extras/rules/` still apply. Start with [docs/INDEX.md](docs/INDEX.md).

## Every feature works on desktop and phone
Mission Control has two interfaces over the same data: the Herdr views on
the desktop (`extras/herdr-app/`) and the phone app (`extras/mobile/`).

- A change to what the user can see or do ships on both in the same piece of
  work. This covers new features, changed behaviour, new fields and removals.
- Plan both before building. A plan or card for a user-facing feature says
  what it looks like on each one.
- Same feature, suited to each screen: the phone gets a layout made for touch
  and a narrow screen, with the same names, states, order and colours.
- Put rules and data in the shared servers (`extras/kanban/`,
  `extras/bridge/`), so neither interface has its own version. Logic both
  need, such as `hd-kanban/graph.js`, is kept free of drawing code and tested.
- The phone talks to several machines. Anything it shows or changes belongs to
  a named machine, and must behave when that machine is offline.
- If something makes sense on only one of them (window layout, a phone
  notification), say so in the plan.
- If the other side can't be done now, ask first. Then add it to
  `features/mobile/TODO.md` and say so in the report.

A user-facing change is done when both sides are built and checked, or the
user has agreed to the gap.

## Contracts
- Phone and bridge: `features/mobile/notes/contract.md`
- Kanban server: `features/kanban/notes/contract.md`

Change the contract before the code. An older phone app must keep working
with a newer bridge, so add fields and methods; don't rename or remove them.

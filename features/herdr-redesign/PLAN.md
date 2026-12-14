# Herdr redesign

Explore a new Herdr window with the user through design rounds, then build
the chosen design as Herdr layouts and mods in `extras/herdr-app/`.

## Decisions so far
- Two views, each a Herdr layout: Inbox (broad) and Workspace (Herdr's
  spaces, tabs and panes as they are). One switch, ⌘1 and ⌘2.
- Inbox items are lead agents, drawn as one card whose edge, body and
  buttons depend on state. Sub-agents are listed inside the card (three,
  then "+N more"). Every section folds; Idle starts folded. Cards are one
  column (up to 1040px) on a shared grid: status, name, location, model,
  age, buttons; sub-agents reuse it. Buttons are right-aligned in the
  top-right corner. Sub-agent rows open in peek ("Keep as tab" there).
  Done and idle cards show an ✕ on hover that confirms before closing the
  tab, naming what closes with it.
- Sizes: type 11/12/13/14px, spacing in 4px steps, controls 28px tall,
  corners 6px (controls), 8px (cards), 12px (window, dialogs, peek).
  Terminal failures are not shown.
- Herdr conventions throughout: blocked, done (unseen), working, idle.
  No Dismiss: done becomes idle once seen (opening it or closing a peek).
- Lead agents name their own tab (`tab.rename`).
- A space is a place to work, not a project. New tab (`tab.new`) and new
  space (`space.new {folder}`) share one dialog with folder search; a new
  space is only created on start, with an optional name and a colour the
  mod stores.
- Reply to a blocked agent from the inbox through `terminal.peek`, so the
  agent's own harness draws the question.
- Usage shows what's left, per account rather than per harness, across
  machines.
- Settle tabs automatically when idle and seen. No hover control and no
  on/off switch for now; right-click Settle and ⌃⇧S settle by hand.

## Rounds
Mocks live outside the repo in the session scratchpad (`herdr-r1.html`
to `herdr-r10.html`).

## Open questions
- Usage sources are settled in `notes/usage-sources.md` (no private endpoints,
  no stored tokens). The Claude SDK's experimental usage method is accepted
  (it degrades to "couldn't read" if it changes). Still open: proving a
  collector on one machine.

# Machines on the phone's Agents and Callouts pages

## Now
David picked variant 2 of `design/machines-r1.html` (2026-12-21). A
DeepSeek V4.1 Flash delegate builds it on Agents and Callouts.

## Decisions
- **Machine button** (round 1, variant 2). The phone's version of the
  desktop bar's machine switch. In the page title row it is only a machine
  icon while All is chosen. With one machine chosen it shows that machine's
  name on a light pill. Tapping it opens a bottom sheet that lists All and
  each paired machine, with Online or Offline beside each one and a check on
  the chosen one.
- **One choice for both pages.** Agents and Callouts follow the same
  machine. It is kept on the phone, and a machine that is no longer paired
  counts as All.
- **Cards mark their machine** with a small machine icon in the corner.
- **Agents uses the desktop Inbox lanes**: Needs you, Finished, Working and
  Idle, each with a large count in its status colour above the lane name.
  To read becomes Finished, Running becomes Working, a stalled agent goes to
  Needs you, and an agent with an open decision is in Needs you. The card
  that counts decisions waiting in Callouts stays at the top of Needs you.
- **Later**: Environments and Kanban follow the choice in a later piece of
  work.

## Goal
The phone's Agents and Callouts pages merge every paired machine into one
list. A card names its machine only in grey text beside its age, so it is
hard to tell machines apart. David wants the machine to show better, and
maybe a way to filter to one machine while still being able to see
everything together.

## Questions for the mocks
- A filter as chips or as a dropdown like the Herdr bar's machine switch
  (`features/machine-switch/`).
- One choice shared by Agents and Callouts, or one per page.
- In "All": machine headings, or one list with a machine marker per card.
- How a card marks its machine: icon, name, a tint for each machine.
- How an offline machine shows in the filter and on its cards.

## Agents lanes like the desktop Inbox
David also wants the phone's Agents page to match the desktop Inbox
(`features/inbox-columns/`). Today the phone has Needs you, Stalled, To read
and Running. The desktop has Needs you, Finished, Working and Idle, with
large counts in the status colour. Callouts stays its own page, and the
card in Agents that says how many decisions are waiting in Callouts stays.
Round 1 mocks both changes together.

## Both interfaces
The desktop already shows one machine at a time through the bar's machine
switch. This work is the phone's side. If the phone gets a marker the
desktop would also want, that goes in the plan once a variant is picked.

## Status
BUILDING

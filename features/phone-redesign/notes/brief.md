# Design brief

The answers from the grill on 2026-12-17, written as the brief for round 3.
Later rounds changed parts of it. What is decided now is in
[../PLAN.md](../PLAN.md) under "Design so far", and the feedback from each
round is in [rounds.md](rounds.md).

## What failed so far
- Round 1 (`design/phone-ui-r1.html`) put four skins on one card list:
  a dark background, translucent rounded cards, pill chips, status dots and
  a five-icon tab bar. It read as generated.
- Round 2 (`design/phone-ui-r2.html`) tried four ways of moving around: a
  swipe queue, full-screen spaces, a thumb scrubber and a map. None of
  them was it.
- Both rounds were designed from the code, without seeing the app on
  screen. Screenshots of the current app would help.

## What the current app shows (screenshots, 2026-12-17)
Screenshots are in `design/current/`.
- In Inbox, Finished fills the whole first screen with seven done rows
  above anything running. Every row has the same weight, and a small dot
  is the only sign of status.
- Agent titles often end in "| parkkeeper", repeating the space name, and
  the line below repeats it again. Titles wrap to two lines. No row shows a
  program logo.
- The machine name, "Davids-MacBook-Pro", is the longest text on every
  screen, in the chips and on every row.
- Spaces lists agents flat, without their tabs, and every row looks the
  same.
- New agent shows two spaces both named "parkkeeper" on one machine. Only
  their colour tells them apart.
- Panels, chips and the tab bar are all close to one navy tone over the
  night photo, so nothing stands out.

## The screen
It's one screen with no tab bar, running from top to bottom:
1. **Summary.** Big, glanceable counts and rings for what needs you, what
   stalled and what's running, in the style of Oura's scores.
2. **Needs you.** Agents that are blocked or asking something. You can
   answer them from here.
3. **Stalled.** Agents that stopped without finishing: errored,
   interrupted or hung. Finished and not yet opened is separate, under
   To read. See [stalled.md](stalled.md).
4. **Spaces.** Every space with its tabs and agents, grouped by machine.
   Machines that are offline still show what they had.
5. **Start.** A button that is always in reach, for a new agent, space or
   piece of work.

Chat, kanban, machines and the new-work flow open as sheets. Sheets nest
at most two levels deep.

## Feel
- A deep dark base with rich, soft, tonal colour, like Oura.
- Big numbers and rings you can read in a second, like Apple Fitness.
- Playful the way Nothing and Teenage Engineering are, which means made by
  people and not a template.
- Colour means something: each space has its colour and each status has
  its colour, both muted.
- Avoid one loud accent on monochrome, state shown by shape alone, and
  stark white.

## Motion
- Things you touch feel satisfying. That covers swipes, snaps, rolling
  numbers, filling rings and haptics.
- Light springs are allowed on touch, with no wobble.
- A living background: soft colour fields that are calm when things are
  quiet and warmer when something needs you.

## Recognising things at a glance
- A space by its colour and mark.
- An agent by its name, the program's logo, and where it lives.
- A machine by its tag and whether it's online.

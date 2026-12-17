# Inbox as columns

## Goal
The Inbox lists lead agents in stacked sections: Needs you, Finished,
Working and Idle. David wants each section as a vertical column, side by
side, scrolling sideways across columns and up and down inside each one,
like the kanban board but looking different enough to tell apart.

## Approach
Design first. Round 1 is [notes/mock-r1.html](notes/mock-r1.html); David picked open lanes (variant 2). Round 2, [notes/mock-r2.html](notes/mock-r2.html), refines it. The
desktop change is in `extras/herdr-app/mods/hd-inbox/main.js`, which builds
the sections in `render()`. The card layout has to fit a column about 320
wide, so the controls move under the text.

## Decisions
- **Open lanes with big counts** (round 2, variant C). Four lanes, Needs
  you, Finished, Working and Idle, each about 330 wide with a coloured line
  on top that fades into the header, and a large count in the status
  colour above the name. Lanes have no fill, thin dividers sit between
  them, and cards are outlined with no fill until hover.
- **Lanes share the window** (round 3), each at least 360 wide, and
  scroll sideways only when they don't fit.
- **Tapping a lane header folds it** into a 72 wide slim rail (round 3,
  variant A), with a width animation. The rail's header lines up with the
  others and shows only the count; the rail under it is tinted faintly. Idle starts folded, as it does today, and
  each lane remembers its state.
- **The phone keeps its own home screen** from the phone redesign. Noted
  in `features/mobile/TODO.md`.
- **The callouts work goes first** in `hd-inbox/main.js`. Its additions
  to `init()`, `model()` and `card()` stay as they are.

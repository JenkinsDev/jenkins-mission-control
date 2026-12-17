# Phone UI

The approved mocks are the reference: `../design/mobile-r2.html`, with New from
`../design/mobile-r3.html`. Both are 360 x 780. One CSS px is one dp. Read
values from the CSS in those files. The options to use are Picture: Valley and
Panels: Dark.

## Folders
| Folder | Holds |
|---|---|
| `src/ui/` | theme, icons and shared pieces. No data, no sockets |
| `src/app/` | navigation, providers, hooks over `src/core` |
| `src/screens/<name>/` | one folder per screen, one owner each |
| `src/terminal/` | terminal surface, strip and key bar |

Screens use `src/ui` for every colour, size, icon and control. A missing piece is
added to `src/ui`, never copied into a screen.

Screens get data only from `src/app/hooks.ts` and move around only with `useNav()`
from `src/app/routes.ts`. Neither file depends on the navigation library.

## Tokens (`src/ui/theme.ts`)
- Text #e4e4fb, muted #a3a3c9, dim #7d7da6. Accent #a78bfa for text,
  icons and lines. Filled buttons are #3f4488 with #f4f4ff on it.
- Status: blocked #fb7185, working #5fd3c4, done #60a5fa, idle #5a5a80. Working is
  a ring, blocked and done are filled, idle is hollow.
- Panel rgba(18,21,42,.84), border rgba(255,255,255,.09), divider
  rgba(255,255,255,.06). Sheet #171a33. Terminal and text areas #0a0c1a.
- Priority: urgent #fda4af, high #fcd34d. Added #86e8c0, removed #fda4af.
- Corners: panel, button and row 10, card, chip 8, sheet 16.
- Spacing in steps of 4. Screen edge 16, inside a panel 16.
- Type: Geist for text, Geist Mono for the terminal and code. Title 24/600, sheet
  title 20/600, body 15/400, label 15/600, small 13, tag 12.
- Touch targets are at least 44 high. Text follows the phone's font size setting
  and must not be cut off at 130%.

## Pieces (`src/ui`)
`Backdrop` (valley picture, right part of night.jpg, with the two-step shade),
`Screen`, `TitleBar` (title, subtitle, back arrow, actions), `Panel`, `PanelTitle`,
`Row`, `StatusMark`, `ProgramIcon`, `Icon`, `Button` (primary, plain), `IconButton`,
`Segments`, `Chips`, `Tag`, `Field`, `Sheet`, `TabBar` with a count badge,
`UsageBar`, `Skeleton`, `Empty`, `Confirm`.

Icons are drawn as SVG from the paths in the mock. Text characters are never
used as icons.

## Motion
Fades and slides of 160 to 240 ms, eased out. No springs, overshoot or entrances
that replay when a screen comes back. Off when the phone asks for less motion.
The picture does not move. Panels are plain see-through colour; live blur is too
slow on Android for long lists.

## Behaviour on every screen
- Every agent shows its machine. An offline machine keeps its last known content,
  marked offline with when it was last seen, and its actions are disabled.
- Loading shows `Skeleton`. Errors say what failed and offer Try again.
- Opening an agent attaches with `watch`, which never resizes the desktop.
  `control` starts only when the user pulls the terminal up.
- Closing an agent asks first.
- Words come from the desktop views wherever the same thing exists there.

## Questions and permission prompts
Every agent's questions use one panel above the message box (`ChoicePanel.tsx`):
the question, its options, and one button. A permission prompt shows the command
or reason above the options. The down arrow hides it.

- Claude, OpenCode, Antigravity and Codex approvals wait in a menu on the terminal
  screen. `MenuPanel` shows one page at a time, as the agent does, and ends with
  a check of the answers when there were several questions. Claude writes nothing to
  its transcript until a question is answered, so the bridge reads the screen
  (`extras/bridge/src/hc/menu.mjs`). It reads the screen again before pressing a key
  and refuses an answer to a menu that has changed.
- Codex's own questions don't wait. `OpenQuestion` shows all of them together
  and sends the answers as one message.
- When the bridge isn't sure of a menu, or the panel is hidden, the page shows the
  live terminal with a key row under it: esc, 1 to 9, the arrows, space and Enter.
  OpenCode's permission prompts haven't been seen yet, so they are expected to land
  here.

Checked on 2026-12-16 with Claude Code 2.1.350, Codex 0.178.0, OpenCode and
Antigravity. A new version that draws its menus differently falls back to the key
row until `menu.mjs` and its test are updated. Answered questions show in the
chat with the chosen options marked.

## Space colours
`space.color` is a token (`ansi4`) or a `#rrggbb` value. Squares use the desktop's
table, from `MARK` in `hd-new/main.js`: ansi6 #22a99a, ansi3 #e3814f, ansi4
#5b8def, ansi5 #8b7cf6, ansi2 #3fae6a, ansi1 #d9649a, with white letters. Other
tokens come from `ansi` in `hd-indigo.json`. No colour means ansi6.

## Page layout rules
- Pages run edge to edge. Lists take their padding from `usePageInsets()` in
  `src/ui/page.tsx`, so content scrolls under the clock and the tab bar and the
  last row still clears them.
- A page's header is part of its scroll. The Agent screen is the exception: its
  header floats, and slides away while reading back.
- Every page uses `TitleBar`, so titles are one size everywhere. A card's own
  title is its page title and may run to five lines; others stay on one.
- The tab bar is docked, full width and opaque. It hides behind sheets, dialogs
  and the keyboard.
- The left and right edge is `spacing.screenEdge` (16) everywhere.
- In a chat, tool steps are folded unless one is running. Short thinking blocks
  show as ordinary text, because Claude saves its notes between steps that way.
- A terminal in control mode waits for the native view to measure its columns
  before it resizes the program. An estimate made lines wrap wrongly.

## Look
- Flat: corners are 8 to 10, outlines barely show, tags are coloured text.
  Only the switcher at the top of Kanban is a pill. Radii live in `theme.ts`.

## Scrolling a terminal
- Claude and Codex draw full screen and keep their own history, so the terminal
  has none. The chat is where the whole conversation scrolls.
- A watched terminal is larger than the phone. A drag moves around the part that
  is cropped, up, down and sideways. A still tap opens the full terminal.
- In the full terminal a drag is sent to the program as a mouse wheel, or as
  arrow keys when it doesn't listen to the mouse. A shell scrolls its own
  history. The keyboard opens on a tap, so scrolling doesn't raise it.

## Card page
- No boxes. From the top: title, the columns as a track, one line of tappable
  words (priority, links, agent), the description, then the history.
- Tapping a column on the track moves the card there. With more than four
  columns only the current one shows its name.
- The history is when the card was made and its notes, oldest first, on a rail.
  The kanban server doesn't record moves between columns.
- The note box is docked at the bottom. Its button starts an agent, and turns
  into Add note while a note is being written.

## Kanban views
- Board and Priority are the same component, `Lanes.tsx`: each column fills the
  screen, swiped sideways, each with its own vertical scroll. The column under the
  finger pushes the shared header away and the others follow it.
- Dependencies is a canvas to drag and pinch. `tree.ts` turns the desktop's
  `graph.js` map upright, so order and neighbours match the desktop. Tap opens
  a card, holding one lights up what it is linked to.
- The header is mounted once for all three views. Switching project keeps the
  current board on screen until the new one has loaded.

## Usage by machine
Chosen from round 1 of the mocks (variant 1).

- Under the title, one row of `Chips`: All, then each paired machine by name,
  each with its number of accounts. Shown only when more than one machine is
  paired. Picking a machine shows only its section. If the picked machine is
  unpaired, the filter goes back to All.
- One section per machine, in the same order as the machine list. The header
  has a status dot (online colour, or idle when offline), the machine name in
  small capitals and, on the right, "N accounts · <age of newest reading>".
- An account signed in on several machines shows under each of them, with
  "Same account on <other machines>" under its bars. This is the rule the
  desktop's By machine view already uses.
- An offline or unpaired machine keeps its section, holding its
  `MachineNotice` in place of cards. Its cards from the last reading are not
  shown.
- Cards inside a section don't repeat the machine name.
- Headers scroll with the list; they don't stick.
- Desktop: the By machine view already sections by machine and shows every
  machine side by side, so the machine filter is phone only.

## Chat spacing
Chosen from round 1 (version 3, "tight but separated"): body 15/23, 10 px
between blocks, 18 px above a heading and 6 px below it, headings as small
muted capitals (12.5 px, letter spacing 0.06 em), 5 px between list items,
tables drawn as a grid, 18 px under a user message and 14 px under a tool row.

## Messages from other agents
Chosen from round 2 (2d). Folded, the message is a pill on a blue dashed line
across the chat: the sender's program icon and name, an arrow, then this
agent's icon and name, and a chevron. The pill is tinted blue
(rgba(96,165,250,0.13), text #bcd6fb), the line is a 1 px dashed
rgba(96,165,250,0.4). A tap opens a dashed blue card under it (border
rgba(96,165,250,0.35), fill rgba(96,165,250,0.07), text 13.5/20) holding the
message; another tap folds it. Blue marks talk between agents; the user's own
messages stay purple. The sender's name comes from the machine state (name,
then title, then program, then the address), and the address alone when the
sender has closed.

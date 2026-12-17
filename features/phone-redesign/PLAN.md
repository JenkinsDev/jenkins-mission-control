# Phone redesign

## Goal
The phone app works, but it's hard to read at a glance and getting around
takes too long. Both the look and the layout need to change. When David
opens it he wants to see what's waiting on him first, then what stalled,
and then be able to start new work right away. Spaces, tabs and machines
should be easy to recognise and manage, and the app should feel fun and
smooth to use.

Underneath all of that, the app exists so David can keep his agents moving
from his phone and not be stuck at the computer. Every screen should help
him build better software faster while away from the desk: see what's
blocking an agent, unblock it in a few taps, and get on with his day.

## Approach
Design first. The brief is in [notes/brief.md](notes/brief.md), every
round and its feedback is in [notes/rounds.md](notes/rounds.md), and what
is settled so far is under "Design so far" below. Nothing gets built until
the design is settled. After that the work ships in three phases, each one
usable on its own:

1. **New look and one-screen home.** Uses data the app already has.
   Errored agents get their own state instead of being folded into "needs
   you".
2. **Stalled detection.** The bridge marks interrupted agents and agents
   that have hung (see [notes/stalled.md](notes/stalled.md)).
3. **Management.** Create and close spaces, organise tabs, show machine
   health and clean up in bulk. Each is its own bridge and contract change.

The design rounds show all three phases, so the look still holds up when
phases 2 and 3 arrive.

## Decisions
- **The problem is the look and the layout equally.** Round 1 restyled the
  existing card list and round 2 changed only how you move around. Both
  missed.
- **The home screen order is what needs you, then what stalled, then
  starting work.** Talking to one agent and reading kanban stay one tap
  away.
- **Stalled, to read and idle are three different things.** An agent is
  stalled when it stopped without finishing: it errored, it was
  interrupted, or it has hung. To read is done (unseen): it finished and
  you haven't opened it, as on the desktop. Idle means it finished and
  you've seen it, so nothing is pending. An agent that ends its turn while
  saying it will carry on is not detected, because no reliable signal
  shows it.
- **The feel is rich and soft, like Oura, with Fitness-style glanceable
  numbers and Nothing / Teenage Engineering playfulness.** A monochrome
  look with one loud accent was rejected. So was showing state by shape
  alone, and so was stark white.
- **Colour keeps meaning for both spaces and statuses, in muted, tonal
  colours on a deep dark base.**
- **Playfulness comes from satisfying motion and a living background.**
  Agent faces, activity lines and jokey copy were rejected.
- **Light springs are allowed on things you touch.**
- **Questions are answered in place on the home screen.** That covers sets
  of single and multiple choice questions with an answer in your own
  words, command approvals, and plain replies. Swipe to allow was rejected.
- **Spaces stay spaces.** Grouping spaces into projects by git remote was
  tried in rounds 3 to 5 and dropped for now. A space belongs to one
  machine, which shows as a tag.
- **There's no tab bar, and the main page is what's active.** Home holds
  the orb summary, then Needs you, Stalled, To read and Running, where
  Running lists every agent and tab at work. Spaces and Kanban are their
  own pages, to the right of Home, reached by swiping sideways like a
  slider. The middle page is Environments: each machine with its usage and
  its spaces. Only the content slides; the background stays. Round 6 had every space on the home screen, which made reaching
  them a long scroll, so that was dropped. Chat, machines and new work
  open as sheets on top, nested at most two levels deep, and Android back
  closes the top sheet. Round 16 shows the pages.
- **Chat opens as a quick sheet, and can go full screen or into terminal
  mode.** The sheet is for a fast look or reply. A full-screen button and
  pulling the sheet up open the whole chat, and a Chat / Terminal switch
  shows the agent's terminal with a row of keys.

## Design so far
What the build must match. Each line names the mock that shows it, in
`design/`. Anything not listed here is still open.

- **Home, top to bottom:** the orb card, then Needs you, Stalled, To read
  and Running. The pager and + button sit at the bottom
  (`phone-ui-r19.html`).
- **Summary and status bar are one thing:** a solid card of four big
  orbs at the top, one per count in its status colour, with a label under
  each (You, Stalled, To read, Running). As you scroll, the card shrinks
  into a pill at the top and the orbs shrink into it, following the scroll
  with no fade. The small orbs have no labels. Tapping an orb at either
  size jumps to its section on Home: You to Needs you, Stalled to Stalled,
  To read to To read, and Running to Running. The orb for the section on screen
  lights up (`phone-ui-r15.html`).
- **Home sections:** Needs you, Stalled, To read and Running. To read lists
  agents that finished and haven't been opened.
- **Section names are big:** each Home section starts with its name in
  large type, with no box around it. Once the orbs have shrunk into the
  bar, the name of the section on screen shows under the bar in its
  status colour (`phone-ui-r20.html`, B).
- **Starting work:** one start button, always in reach, opens a sheet to
  start a new agent, a new space or a new kanban card. That's the only
  place to start them.
- **Corners are moderate:** cards around 14px, small controls less. Orbs
  stay round. The pill shapes and 24px cards of rounds 10 to 16 were too
  rounded.
- **Side pages have no big titles.**
- **Waiting card:** card D, a band tinted in the space's colour with
  space, tab, machine and age, then the program logo and agent name, then
  the question. Questions, options and answering are as in round 5
  (`phone-ui-r7.html`, card D; `phone-ui-r5.html` for answering).
- **Stalled rows:** space mark, agent name, the reason and age in amber,
  and one action: Retry, Continue or Look (`phone-ui-r10.html`).
- **Nothing sits beside a title.** A name or title gets a line to itself
  and may wrap. Counts, times, machine names and other details go on the
  line under it, never at the end of the title's row. Times are written
  out ("40 min ago"), not shortened to "40m".
- **Spaces:** shown inside each environment on the Environments page.
  Round 16's rows with count chips were rejected, and round 17 tries a list
  and tiles. Before that: grouped by machine, one solid card per machine
  with one row per space (round 10, layout B). A row is the space's mark, its name, and
  under the name its counts as tinted chips in status colours, zeros left
  out. A legend of the four status colours sits at the foot of each
  machine card (`phone-ui-r10.html`, B with the legend under each card;
  `phone-ui-r11.html` with the title rule).
- **Agents inside a space:** listed straight under the space, with a
  status dot and the name. There's no level in between, so no tab
  headings. Running is a ring and idle a
  faint ring. How the details show under the name is open in round 11.
- **Legibility:** everything you read sits on a solid card. The background
  shows only at the top and in the gaps.
- **Background:** Aurora 3 in WebGL. It's cool and slow when calm, takes
  the colour of the space that needs you, turns amber when something
  stalled, and moves and dims as you scroll. It has no touch effects.
  Close but not final (`phone-ui-r8.html`, number 3).
- **Callouts ship with phase 1.** Decisions and notes posted by lead
  agents are designed in these rounds. See
  [notes/callouts.md](notes/callouts.md) for what's known and what's
  open.
- **Chat:** a quick sheet that can go full screen and switch to a terminal
  with a row of keys (`phone-ui-r6.html`).
- **Status colours:** needs you `#f0849a`, stalled `#e8b06a`, to read
  `#86aaf0`, running `#72d0c2`, idle `#7d7b93`. The desktop has to match
  these.

- **Kanban columns swipe sideways.** The board's real columns sit side by
  side on the Kanban page, and swiping past To do goes back to
  Environments. Tabs and the pager still work (David, callout #18,
  `phone-ui-r24.html`).
- **Decision options should be structured, not parsed.** Parsing bold-led
  bullets into buttons was rejected as messy; David leans toward decisions
  carrying their own options (callout #16). The contract change is
  proposed in callout #19.

## Scope
In scope across all phases: the one-screen home, answering, chat and
reading, starting agents, creating and closing spaces, organising tabs
(add, rename, close, reorder, move an agent), machine health (online, last
seen, load, bridge version, restart), bulk cleanup, and kanban as a sheet.

Out of scope: project grouping, agent faces or characters, and a light
theme.

## Desktop parity
Laying the phone out as one screen is phone-only. The errored state,
stalled detection and the management actions are data and behaviour
changes, so they ship on the desktop as well, following `AGENTS.md`. Each
phase's plan says what the change looks like on each side.

## Docs
Settled when building starts. These are likely to change:
`features/mobile/notes/contract.md` and the docs pages for the phone app and
the bridge.

## Status
PENDING. Design round 19 (`design/phone-ui-r19.html`) is with David:
round 18 tightened, with sticky section headers on Home and a board picker
grouped by machine on Kanban. Mocks use
only what's in [notes/real-data.md](notes/real-data.md). Also open: how an agent's details
show under its name (round 11), and whether Aurora 3 needs more tuning.

# What the real data has

Mocks show only what exists. Every field, label and name in a mock comes
from this page, the code, or the user's real data. Nothing is invented,
including nicknames, account names and behaviour. If a design wants
something that isn't here, it's marked in the mock as a new feature and
asked about first.

Checked on 2026-12-17 against `hc ls`, the app's code and the screenshots
in `../design/current/`.

## Machines
- Real names: `Davids-MacBook-Pro` and `david-desktop`. There are no
  nicknames. `EnvironmentInfo` has id, name, platform and version
  (`extras/mobile/src/core/protocol.ts`).

## Spaces and tabs
- A space has id, name, folder, colour and tabs.
- The structure is machine, space, then its agents. There's no level in
  between: no subgroups or categories inside a space. A tab has id, name
  and terminals, and tab names are numbers in practice (`hc ls` shows
  "Vega Omega / 1"). Agents are listed straight under their space, never
  under tab headings. Rounds 10 to 17 invented tab names like "phone" and
  "android" as a subgroup.
- Real spaces seen: Vega Omega, Mission Control, Tidy on the MacBook;
  mission-control, parkkeeper and others on the desktop. Tidy had no
  agents.

## Agents (terminals)
- Fields: title, program (`claude-code`, `codex`, `opencode`, or plain
  programs like `fish` and `node`), status (working, blocked, done, idle,
  error), since, startedAt, space, tab.
- Real titles seen: "Vega Omega execution safety lead", "Resume project
  ownership | vega-omega", "VO-27, VO-28, VO-29 research baseline",
  "Vo-baseline research-baseline restart", "Herdr Android integration
  over Tailscale", "Phone UI components redesign", "Mission control
  kanban card rules".
- Plain shells (fish, node) are terminals too. Whether they show next to
  agents is a design question.

## Usage
- Per machine, a list of accounts. Each has tool, account (an email),
  plan, state, error, when it was read, and limits.
- Real accounts: "Claude Team" and "Codex Team", each showing the email
  and "Read now".
- Limits seen: This session, This week, and Fable (a model limit). Each
  shows "% left" and a reset, "Resets at 1:50 PM" or "Resets on Monday".
- The current app's Usage screen has an All filter plus one per machine
  (All 7, Davids-MacBook-Pro 4, david-desktop 4).

## Kanban
- Projects such as Mission Control, with columns To do, In progress and
  Done. Counts seen: 3, 0 and 23.
- A card shows its id (MC-15), priority (Normal, Low), title, and a
  dependency line when it waits on another card ("After MC-15"). When an
  agent works on it, the agent's name and status.
- Views: Board, Priority and Dependencies.

## The desktop
- Real spaces on david-desktop, from the New agent screen: "~",
  "parkkeeper" and a second "parkkeeper". The "mission-control" and
  "parkkeeper tools" spaces in rounds 6 to 17 were invented.
- Its terminals can't be read from the MacBook with `hc`, so mocks don't
  show its agents or usage until they're read through the bridge.

## What an agent is doing now
- Each terminal has a status line, `status.msg` (`Terminal.message` in the
  app), such as "Port the branch's tests behind the flag and add flag-off
  cases". It's the best "what is it doing" line available.

## Real agents on the MacBook (2026-12-17, all working)
| Terminal | Space / tab | Title |
| --- | --- | --- |
| t8r | Vega Omega / 1 | Vega Omega execution safety lead |
| t95 | Vega Omega / 2 | Vega Omega research consolidation integration |
| t8v | Vega Omega / 3 | VO-27, VO-28, VO-29 research baseline |
| t8t | Vega Omega / 4 | Vo-baseline research-baseline restart |
| t94 | Mission Control / 1 | Phone UI components redesign |
| t96 | Mission Control / 2 | Agent callouts and notifications |

## Starting things
- New agent (current app): Machine, Where (spaces on that machine plus
  "Find a folder"), Agent (Claude Code, Codex, OpenCode, Antigravity),
  Model (Opus, Sonnet, Fable), First message, Start. `agent.start` takes
  space or folder, command or template, model, message and name.
- Creating and removing spaces is planned (phase 3 in PLAN.md), so New
  space belongs in the + sheet. Today there's no separate call for it:
  starting an agent in a folder that isn't a space makes Herdr create one
  ("An unknown space id makes Herdr create the space", contract). The New
  space form's fields get settled when phase 3 is planned.
- New card (current app): Title and Column, then "Add card".

## Real boards
- Projects: Mission Control (MC, 26 cards), Tidy (TI, 15), Vega Omega (VO,
  29), Veya (VE, 0).
- MC: To do MC-15 "Decide on Firebase for phone notifications" (normal),
  MC-16 "Notifications: needs you and finished" (normal, needs MC-15),
  MC-25 "Phone: read OpenCode's permission prompt" (low). In progress
  none. Done 23.
- VO: 7 to do, 19 in progress, 3 done. Priorities urgent, high, normal and
  low. Cards are assigned to terminals (@t8r, @t8t, @t8v) and link as
  "needs" and "goes with". Card titles start with a code such as
  "P0 · 04".

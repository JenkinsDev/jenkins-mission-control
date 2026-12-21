# The phone app's screens

What the phone app (`extras/mobile/`) shows and how callouts reach it. The
look was settled in the [phone redesign](../features/phone-redesign/PLAN.md);
installing and pairing are in [setup/mobile.md](setup/mobile.md), the wire
interface in [contracts/mobile.md](contracts/mobile.md), and the colours
behind the screens in [phone-backgrounds.md](phone-backgrounds.md).

## Pages
The app opens on a row of four pages with an icon dock at the bottom. Swiping
sideways moves between pages and the dock icons jump to one. Only the content
slides, and the background stays. Android Back goes to Agents from any other
page. The plus button opens a sheet over the pages.

| Page | What it shows |
|---|---|
| Agents | Every agent on every paired machine, in four lanes |
| Callouts | Decisions and notes that agents posted, in three lanes |
| Environments | One block per machine with its callouts, usage and spaces |
| Kanban | The board of the machine that runs the kanban server |

Agents, Callouts and Kanban are made of lanes that swipe sideways. Pulling
past the first or last lane moves to the next page.

Chat, terminal, files, web pages, Machines and Settings open as screens above
the pages. A card opens as a full-screen overlay on Kanban.

## Agents
A colour bar at the top has one segment per lane. Tapping a segment goes to
that lane, and a segment is wider when its lane holds more agents. Each lane
scrolls on its own.

| Lane | Colour | Holds |
|---|---|---|
| Needs you | `#f0849a` | agents blocked on a question or approval |
| Stalled | `#e8b06a` | agents that errored or were interrupted |
| To read | `#86aaf0` | agents that finished and haven't been opened |
| Running | `#72d0c2` | agents at work |

The same colours mark states everywhere in the app. Idle agents are `#7d7b93`
and appear only on Environments. Helpers show under their lead, three at a
time with "+N more" for the rest. While any decision is open, the first row of
Needs you reads "N decisions in Callouts" and opens that page.

## Callouts
A callout is a message a lead agent posts with `post_callout`. A decision
stays open until it is answered or closed. A note is read once. The rules are
in [contracts/kanban.md](contracts/kanban.md).

| Lane | Holds |
|---|---|
| Decisions | open decisions |
| To read | notes not read yet |
| Earlier | answered or closed decisions, and notes already read |

Each lane is newest first, merged across machines. A card names the machine
and says how long ago the callout was posted. The dock icon carries a badge
with the number of open decisions on all machines.

A decision that has `options` shows them as buttons, with check boxes when
`multiple` is set, and "Other answer" opens a text field. Close ends a
decision without an answer. A decision with no options shows the text field
only. Opening a note marks it read, and a note can be replied to. Both open a
sheet with the full text and a button to open the chat where it was posted. Links, file paths and local
HTML links in a title or body open the File or Web screen like they do in the
chat.

A machine that is offline keeps its callouts on screen and its answer buttons
are turned off, with "<machine> is offline" under the card.

Environments lists the same callouts per machine in a collapsible Callouts
section, with a decision counted as Needs you on that machine's spaces.

## How callouts reach the phone
Callouts are stored by each machine's kanban server. The phone never talks to
that server. It sends the bridge's `kanban.request` method, and the bridge
makes the REST call to `127.0.0.1` and returns `{status, body}`. The bridge
accepts only the kanban routes listed in
[contracts/mobile.md](contracts/mobile.md); anything else is refused. A
machine whose state has `kanban.available` false, or that is offline, refuses
the request with `unavailable`.

`src/core/callouts.ts` keeps one record per machine and does the following.

- **Loading.** Two requests per machine, `GET /callouts?pending=1&limit=500`
  and `GET /callouts?limit=50`, merged by id. The first keeps an old open
  decision from dropping out behind newer callouts, and the second fills
  Earlier.
- **Refreshing.** It loads when a machine comes online and whenever the
  `rev` in that machine's kanban state changes. The kanban server doesn't
  raise `rev` for every callout change, so it also asks every online machine
  every 30 seconds (`CALLOUT_POLL_MS`). Until that is settled
  ([phone-redesign TODO](../features/phone-redesign/TODO.md)) a new callout
  can take up to 30 seconds to show.
- **Answering.** `PATCH /callouts/:id` with `{answer}`. The server stores the
  answer and closes the decision but doesn't tell the agent, so the phone
  also puts `Answer to your decision #<id> "<title>": <answer>` in the
  outbox for the agent's chat. That is the text the desktop Inbox sends. The
  outbox keeps it across a restart and sends it once, in order.
- **Closing and reading.** `PATCH` with `{closed: true}` or `{read: true}`.
- **Replying to a note** goes through the outbox only, as
  `About your note #<id> "<title>": <text>`, and marks the note read.

Each request names its machine. A callout id belongs to one machine, so the
phone always keeps the machine id beside it.

An older kanban server that predates `options` or `multiple` leaves the
fields out, and the phone treats the decision as a plain text question.

## Environments
One block per paired machine, with its name, platform icon and an online dot.
Under it are three sections that open and close.

- **Callouts** lists that machine's callouts, decisions first.
- **Usage** shows the machine's accounts and their limits with the time to
  reset.
- **Spaces** lists each space with the agents in it, a status dot per agent
  and a legend of the four lane colours. A space belongs to one machine.

Add a machine opens the New machine form in the plus sheet. Manage machines
opens the Machines screen to rename or remove one.

## Kanban
Columns of the machine's board sit side by side and swipe sideways, each
scrolling on its own. The header has a board menu grouped by machine,
full-screen search, and the Features and Columns sheets. A card opens as a
full-screen overlay with its notes as a timeline. Features on the Kanban page
are described in [setup/mobile.md](setup/mobile.md). When a machine is
offline the last board still shows and changes are turned off.

## Plus sheet
The plus button is always in reach and is the only place to start things. It
opens one sheet with four forms: New agent, New space, New card and New
machine. New agent searches for a folder and picks the program and model.
New space calls `space.create`. Android Back closes the top sheet, and sheets
close by dragging down on their handle.

## Chat
Tapping an agent opens its chat as a screen of turn cards. The composer has a
mic button for dictation, and the chat can show the agent's terminal full
screen. A question the agent is blocked on is answered through `agent.choose`.

## Old screens
The Inbox, Spaces and Usage screens still exist in `src/screens/` and are
exported from `src/app/screens.tsx`, but no page or route opens them. Their
data models are reused by Agents and Environments.

## On the desktop
The same states, names and colours appear in the Herdr Inbox
(`hd-inbox`, see [setup/herdr.md](setup/herdr.md)) and the kanban board
(`hd-kanban`). The page layout, lanes and plus sheet are phone only.

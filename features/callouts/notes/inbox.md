# Callouts in the Herdr Inbox

The first desktop version, agreed with David on 2026-12-17: he can see
callouts and respond to them in the Inbox, in the existing card style. A
design round can refine the look later. Another piece of work,
`features/inbox-columns/`, is turning the Inbox sections into columns, so
the changes to `main.js` stay small and everything else lives in new files.

## Files
All in `extras/herdr-app/mods/hd-inbox/`.

- `api.js`: the kanban client. `BASE`, `request` and `getChanges` copied
  from `hd-kanban/api.js` (mods can't import each other), plus
  `listPending()`, `patchCallout(id, patch)`.
- `callouts.js`: logic with no drawing code, tested with `node --test`.
- `callouts-view.js`: the drawing for callout rows.
- `test/callouts.test.mjs`: tests for `callouts.js`.
- `main.js`: the loop, the state rule and the two places callouts show.

## Data
The view loads `GET /callouts?pending=1&limit=500` and follows
`GET /changes?since=<rev>` the way `hd-kanban/board.js` does. When the
server doesn't answer it shows no callouts, says nothing, and tries again
after 5 seconds.

## Where they show
- **On an agent's card,** under the line that says what it is doing and
  above its sub-agents: that agent's pending callouts, decisions first,
  oldest first within each kind.
- **A card for closed agents.** Pending callouts whose agent address isn't
  a live lead agent in the Inbox go on one extra card named "From closed
  agents", shown first in "Needs you" when any of them is a decision, and
  first in "Finished" when they are all notes.

## State
- A lead agent with an open decision is `blocked`, so it sorts under
  "Needs you". It counts once, however many decisions it has.
- Unread notes don't change an agent's state.
- When the agent itself isn't blocked, the doing line reads
  "1 decision is waiting for you" or "3 decisions are waiting for you".

## A callout row
Each callout is its own panel, stacked with no fixed widths so it fits a
narrow column. The first version drew them as loose rows on the card, which
David found unreadable.

1. The panel has a raised background, a border and a stripe on its left in
   the blocked colour for a decision and the done colour for a note.
2. The title is on its own line, in semibold, and wraps. Under it, dim:
   `Decision` or `Note` in the kind's colour, the age in words ("6 min
   ago", "2 hours ago", "3 days ago", "just now"), and the card id when
   there is one. A chevron on the right shows whether it is open.
3. Clicking the header opens the panel: a divider, the body rendered as
   Markdown on the title's left edge, then the actions.

A click anywhere in the callout area stays there, gaps included. Only the
rest of the agent's card opens the agent.

Actions for a decision: **Answer** and **Close**. For a note: **Reply** and
**Mark read**. Answer and Reply open a text field under the row with
**Send** and **Cancel**.

## Options on a decision
A decision can carry `options`, a list of 2 to 6 short strings (see the
contract). A decision without them works as described above.

- When an open decision has options, its panel lists them under the body,
  one per row at the panel's full width, in the order given, with the label
  on the left and free to wrap. This matches the phone mock. The first
  version put them in one wrapping row with the other buttons, which David
  asked to have laid out better.
- Under the list is the action row: **Other answer** and **Close**.
- Clicking an option selects it. The selected one takes the accent border
  and tint, and the action row becomes **Send** and **Cancel**. Nothing is
  sent until Send. Clicking another option moves the selection.
- **Send** sends the option's text as the answer, by the same path as a
  typed answer.
- **Other answer** opens the text field as Answer does today, and clears
  the selection.
- On the closed-agents card the options show the same way, and Send only
  records the answer.

## Sending
- **Answer** sends `Answer to your decision #5 "<title>": <text>` to the
  agent with `hc(["send", address, message])`, then records it with
  `PATCH /callouts/5 { answer }`, which closes the decision.
- **Reply** sends `About your note #7 "<title>": <text>` the same way, then
  marks the note read.
- If the send fails, nothing is recorded, the text stays in the field, and
  one line under it says why. `hc send` refuses an agent that is waiting on
  a question: "This agent is waiting on a question. Answer that first."
- **Close** and **Mark read** only call the server.
- On the closed-agents card there is nobody to send to. A decision has
  **Record answer**, which only saves the answer, and **Close**. A note has
  **Mark read**. There is no Reply.

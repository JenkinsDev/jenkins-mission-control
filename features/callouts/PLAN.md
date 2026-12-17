# Callouts

## Goal
An agent can ask David a question, which blocks it, or say something in the
chat, which scrolls away while the work continues. Nothing sits between the
two. Important things get missed, and an agent that ends its turn with
decisions still open looks the same as one that finished. In the example
that started this, an agent stopped with five decisions open and mentioned
them in one sentence that pointed back to an earlier message.

A callout is a short message a lead agent posts to David on purpose. David
can see them in one place, mark them read, reply to them and answer the
ones that need a decision.

## Approach
- **Two kinds.** A note is something David should know, and it is unread
  until he reads it. A decision is something only David can settle, and it
  stays open until it is answered or closed.
- **Stored in the kanban server.** One new table and a few routes. The
  global rev covers it, so the views refresh through the `/changes` poll
  they already use. The phone reaches it through the bridge's existing
  `kanban.request` passthrough.
- **Posted with an MCP tool.** `post_callout` and `close_callout` on the
  kanban server, so Claude, Codex and OpenCode all have them.
- **An agent with an open decision counts as "needs you"** on the desktop
  Inbox and the phone, including when it has stopped.
- **Replies go into the agent's chat** as a normal message that quotes the
  callout. Replying to a decision closes it and keeps the answer on it.
- **Three things remind the agent.** An always-on rule that names the
  moments, a line in the tool replies, and a Stop hook for Claude Code.
- **Callouts linked to a card show among its notes** for David. The text
  `get_card` gives agents doesn't include them.

The sketch of the table, routes, tools, rule and hook is in
[notes/design.md](notes/design.md).

### On each interface
- **Desktop (Herdr).** The Inbox raises an agent with an open decision to
  "Needs you" and shows its unread notes. A callout can be read, marked
  read, replied to and closed there. The card dialog shows a card's
  callouts among its notes. The look goes through a design round first.
- **Phone.** The same names, states, order and colours. It is designed in
  the phone redesign's mock rounds and built with that feature's phase 1
  (see `features/phone-redesign/PLAN.md`). The redesign agent was briefed
  on 2026-12-17.
  Its notes are in `features/phone-redesign/notes/callouts.md`.
- **Shared with the redesign.** An open decision uses the needs-you colour
  and an unread note the to-read colour, from the status colours in
  `features/phone-redesign/PLAN.md`. A callout's title gets its own line
  with the details under it, and times are written out ("6 min ago").
- **Open, for David:** whether an agent with several open decisions counts
  once or once per decision in the Inbox and the phone's summary. The
  redesign agent leans towards once per agent, with the decisions stacked
  on that agent's card.
- **Phone only:** notifications for callouts, once MC-16 exists.

## Decisions
- **The name is callout.** "Report" was the first choice, but Herdr
  terminals already carry a `report` field, which is the status line on
  each Inbox card.
- **Note and decision, with no priority levels.** Levels were cut once the
  two kinds existed. What raises a phone notification is decided with
  MC-16.
- **A tool, with no marker in the chat text.** A tool works the same on
  every harness and doesn't depend on parsing output.
- **No model reads the chats to file callouts.** David rejected it because
  of the usage it adds.
- **The Stop hook is in the first version.** It covers Claude Code only.
  Codex and OpenCode rely on the rule and the tool replies. Codex
  documents a Stop hook of the same shape, so it can follow later.
  OpenCode has none that we found. The kanban work
  put a Stop hook off for that reason. It is in here because the example
  that started this was an agent stopping with decisions open, which is
  when the hook runs.
- **The final summary of a finished agent stays as it is.** It isn't turned
  into a callout.
- **Replies are off when the agent's terminal is closed.** An agent that
  finished its turn with its terminal open can still take a reply. Waking a
  closed agent's session is wanted later.
- **No session id is stored.** The bridge knows it but the kanban server
  doesn't. A callout's id is in the agent's transcript from the tool reply,
  so a later wake-up can find the session by searching for it.
- **Offline phone: read marks and replies are queued** and sent when the
  machine is back. Turning them off was simpler and David preferred
  queuing.
- **Lead agents only.** Delegates tell their lead, and the lead posts.
- **Tool replies stay short.** `post_callout` answers with one line, plus
  one line per open decision from that agent, at most five.
- **A decision carries its options as data.** `post_callout` and
  `POST /callouts` take an optional list of 2 to 6 choices, stored with the
  decision, and the views show them as buttons. The answer stays free
  text, so the user can still write anything else. Turning bold-led bullets
  in the body into buttons was rejected as messy (David, callouts #16 and
  #19, 2026-12-17). Contract: features/kanban/notes/contract.md.
- **The phone side ships with the phone redesign.** Building it into the
  current screens would mean building it twice. Until then callouts show on
  the desktop only. David agreed to this gap on 2026-12-17.

## Scope
In: the kanban contract and server, the two tools, the rule, the tool
nudges, the Stop hook and its install step, the desktop Inbox and card
dialog, the phone design input, docs.

Out, for later: waking a closed agent's session to deliver a reply, phone
notifications (MC-16), the phone build (phone redesign phase 1), a Stop
hook for Codex or OpenCode.

Out: the agent state that showed "running" after the agent had stopped.
That is a separate bug in state detection.

## Docs
- `features/kanban/notes/contract.md`: the table, routes and tools.
- `docs/setup/kanban.md`: what callouts are and where they are stored.
- `docs/setup/overview.md`: the new rule file and the Claude Code hook that
  `install.sh` adds.
- `docs/setup/herdr.md`: callouts in the Inbox and the card dialog.
- `features/mobile/TODO.md`: the phone gap.

## Status
IN PROGRESS. David approved building on 2026-12-17.

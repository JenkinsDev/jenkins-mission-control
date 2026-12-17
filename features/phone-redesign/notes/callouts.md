# Callouts in the redesign

Callouts are planned by a separate session, and their plan will live in
`features/callouts/` once David agrees it. David agreed that the phone side
of callouts ships with this redesign's phase 1 and is designed in these
rounds. The current phone screens won't get it. This page holds what the
redesign needs to know. The callouts plan is the source of truth once it
exists.

## What a callout is
A short message a lead agent posts to David on purpose and then keeps
working. Sub-agents don't post; they tell their lead.

- **Note:** something David should know, such as a decision the agent made
  alone, a departure from the plan, something out of scope, a skipped or
  unverified step, or a milestone. It is unread until he reads it.
- **Decision:** something only David can settle. It stays open until it's
  answered or closed, whether or not he has read it. One agent can have
  several open at once, and five is a real case.

There are no priority levels, and routine progress is not a callout.

A callout carries its kind, a title, a Markdown body, the agent that
posted it, the agent's machine, an optional kanban card, when it was
posted, whether it's read, and for a decision whether it's open and
David's answer.

## What David can do
Read it, mark it read, or mark all read. Reply, which goes to the agent's
chat as a message quoting the callout and is queued if the agent is busy.
Answering a decision closes it and keeps the answer, and he can also close
one without answering. He can open the chat at the point it was posted,
and open the linked card.

## How it fits the redesign
- An agent with an open decision counts as **needs you**, even when it has
  stopped and would otherwise look finished or idle. This covers the case
  `stalled.md` leaves out, an agent that ends its turn with work pending.
- Unread notes count as **to read**. Whether a note is its own row or a
  count on the agent's row is for the rounds to explore.
- Decisions can be answered in place on the home screen, like the
  questions in card D. To be confirmed with David.
- Titles follow the title rule in PLAN.md: a title on its own line, with
  the agent, machine and time under it.
- In the chat, a callout shows as a block at the point it was posted.
- The desktop Inbox gets the same names, states, order and colours.

## States the mocks must show
- One open decision, and five open from one agent.
- A decision answered, and one closed without an answer.
- A note unread, and read.
- A working agent with an open decision beside a stopped one with one.
- An agent with a blocking question and open decisions at the same time.
- Reply turned off because the agent's terminal is closed.
- Machine offline: loaded callouts still show, and read marks and replies
  are queued like the chat outbox bubble.
- No callouts at all.

## Open
- The names of the two kinds. "Note" also names kanban card notes.
- Which kinds send a phone notification once MC-16 exists. Decisions are
  the likely ones.
- How rings and counts treat them. The rings count agents today, so an
  agent with five open decisions might count once under You, or five
  times.

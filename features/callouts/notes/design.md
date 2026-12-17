# Callouts design sketch

A sketch from planning on 2026-12-17. The contract page
(`features/kanban/notes/contract.md`) is changed first and becomes the
reference once it is. Names and fields here can still change until then.

## Table
Schema version 3 of `extras/kanban/src/store.mjs`.

```sql
CREATE TABLE callouts (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  kind       TEXT NOT NULL,       -- 'note' or 'decision'
  agent      TEXT NOT NULL,       -- hc terminal address of the lead that posted it
  card_id    TEXT REFERENCES cards(id) ON DELETE SET NULL,
  title      TEXT NOT NULL,
  body       TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  read_at    INTEGER,
  closed_at  INTEGER,             -- decisions only
  answer     TEXT                 -- David's reply to a decision
);
```

Every change bumps the global rev, as card changes do.

## Routes
| Method and path | Body | Answers |
|---|---|---|
| `GET /callouts` | | `{ callouts, rev }`, newest first. `?agent=`, `?card=`, `?open=1`, `?unread=1` narrow it. |
| `POST /callouts` | `{ kind, agent, title, body?, card? }` | 201 `Callout` |
| `PATCH /callouts/:id` | `{ read?, closed?, answer? }` | `Callout`. An `answer` on a decision closes it. |
| `POST /callouts/read` | `{ agent? }` | marks all read, or all from one agent |

`GET /cards/:id` gains `callouts: [Callout]`. Nothing is renamed or
removed, so an older phone app keeps working.

## Tools
| Tool | Arguments | Answers |
|---|---|---|
| `post_callout` | `agent`, `kind`, `title`, `body`, `card?` | `Posted decision #12.` then one line per open decision from this agent, at most five, then `and N more` |
| `close_callout` | `id`, `agent` | `Closed #12.` |

`format.mjs` leaves callouts out of the card text agents read.

## Reminders
- **Rule.** A new `extras/rules/callouts.md`, loaded in every session. It
  names the moments for a note (a decision made without asking, a departure
  from the plan, something found outside the scope, something skipped or
  unverified, a milestone on long work) and for a decision (anything only
  David can settle, posted one per decision before the turn ends). It says
  routine progress isn't a callout, delegates tell their lead, and a
  decision answered in the chat is closed with `close_callout`.
- **Tool nudges.** One sentence in the MCP `instructions`, and one line at
  the end of the `start_card` reply.
- **Stop hook.** A small script with no model in it. It does nothing when
  `HC_TERMINAL_ID` is unset, when the agent is a delegate, when the hook
  already fired this turn, when the turn was short, or when the agent
  posted a callout this turn. Otherwise it stops the turn from ending once
  and asks the agent to post any open decisions and anything David needs to
  know, or to stop if there is nothing.

## Replies
The view sends the reply into the agent's chat (`agent.send` on the phone,
Herdr's own send on the desktop), then records it with `PATCH`. The message
quotes the callout's id and title. The phone queues both steps when the
machine is offline, next to the chat outbox in `src/core/outbox.ts`.

## Needs you
Both inbox models raise a lead agent's state to blocked when it has an
open decision: `model()` in `extras/herdr-app/mods/hd-inbox/main.js` and
`cardsFor()` in `extras/mobile/src/core/inbox.ts`.

## Checked
- **Terminal addresses** are permanent on one core, so a reply to a live
  address reaches the agent that posted. See
  [herdr-findings.md](herdr-findings.md).
- **A delegate has a parent** in `hc get <address> --json`.
- **`hc send` refuses a blocked terminal** unless `--force` is passed. A
  reply to an agent that is waiting on a question has to account for that.
- **The Stop hook** gets `stop_hook_active` and `last_assistant_message` on
  stdin and holds the turn with `{"decision":"block","reason":...}`. See
  [stop-hook.md](stop-hook.md).

- **The hook in a live session** fired after a nine-tool turn and let the
  second stop through. In a second turn the agent posted a decision by
  itself and the hook stayed silent.
- **Installing the hook** is a `hooks.entries` item in
  `config/skillshare.yaml`, which `skillshare sync` writes into
  `~/.claude/settings.json`.

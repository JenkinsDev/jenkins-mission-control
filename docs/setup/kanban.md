# Kanban

Projects with columns, cards and notes, shown in Herdr's Kanban view (⌘3)
and open to every agent through MCP. The same server stores callouts, the
messages agents post to you while they carry on.

## Server
`extras/kanban/server.mjs` is a Node 24 program with no npm dependencies.
It listens on `127.0.0.1:4317`, is the only writer of the data, and serves
a REST API for the Herdr view and an MCP endpoint at `/mcp` for agents.

- Herdr starts it. The title bar (`hd-bar`) checks `/health` when a view
  opens and, if nothing answers, runs it as an hc terminal named
  `mc-kanban`. Read its log with `hc read mc-kanban`.
- After changing the server's code, stop it with `hc kill mc-kanban`. The
  next view that opens starts the new code.
- A second copy exits at once when the port is taken.
- `MC_KANBAN_PORT` and `MC_KANBAN_DATA` change the port and data folder.
  The view and the MCP entry both expect port 4317.
- It refuses requests whose `Host` isn't `127.0.0.1` or `localhost`, and
  any request with an `Origin` header, so a web page can't reach it.
- Herdr on another computer reaches it through Herdr's own ssh link to this
  machine. When the bar's machine switch picks this machine there, the
  `request()` helper in `hd-kanban/api.js` and `hd-inbox/api.js` runs `curl`
  here with Herdr's `exec(..., {on: machine})`, built by `remote.js`, so the
  server still only listens on `127.0.0.1`. A request takes about 75 ms.

## Data
One SQLite file, `~/.local/state/mission-control/kanban/kanban.db`, in WAL
mode. It is not in the repo and not synced. Back it up by copying the
folder while the server is stopped, or with `sqlite3 kanban.db ".backup
copy.db"` while it runs.

The server never deletes or recreates a database. It refuses to start on a
file that isn't a database or that a newer version wrote. When it opens a
database from an older version it first saves a copy as
`kanban.db.v<version>-<time>` in the same folder, then upgrades it. The
current version is 7. A server from before the upgrade can't open
the upgraded file.

- A project's id is its key, such as `MC`. It is made from the name and
  never changes. Cards are numbered from it: `MC-12`. A number is never
  reused.
- A card edit carries the `rev` it was based on. If the card changed in
  between, the edit is refused and the person or agent reads it again.
  Moves, notes and the agent link don't need a `rev`.
- A card's priority is urgent, high, normal, low or none. Setting it doesn't
  need a `rev`.
- Two cards of a project can be linked. `needs` means one waits for the
  other. `with` means they are finished together. A link that would make
  cards wait for each other is refused. Links only inform: a waiting card
  can still be moved and started.
- A column can count as done. Cards in it, and archived cards, no longer
  hold anything up. A column named "Done" starts that way. The last column
  isn't assumed to be done, because new columns are added last.
- Cards have no dates. The Priority and Dependencies views order them by
  priority and links.
- A column that still holds cards can only be deleted by naming the column
  that takes them. A project keeps at least one column.
- An archived project refuses changes until it is restored. It can be
  deleted as it is.

## Features
A feature is a piece of work in one project, recorded on the board when an
agent makes its `features/<slug>/` folder. Its slug is the folder name and
never changes. A card can be in up to 10 features of its own project, and
its features are always set as a whole list. The server doesn't read the
folders; the feature-development-flow skill keeps the two in step.

The server works out each feature's state from its unarchived cards:
- **Active:** some cards are open.
- **Nothing left:** every card is in a done column.
- **Stale:** some cards are open and nothing changed for 7 days. Notes
  count as a change, though they don't touch a card's `updated_at`.
- **No cards yet:** it has no cards.

Archiving a feature hides it from the board and from its cards but keeps the
links, so restoring it brings its cards back. Agents can create and archive
features; deleting and restoring are done in the views. Herdr and the phone
show a count on each card, a Features list with New, Archive and Restore,
and a filter to one feature's cards.

## Checklists, tags and history
A card can hold a checklist of up to 50 items. Each item is one of three
kinds: a to-do is a step of the work, a check is a verification step the
agent performs, and a human check is a verification step for you. A card
needs no items, and checks are optional. An item is open, done or skipped.

`finish_card` is refused while any item is open, your checks included, so
a card is never finished while it still needs verification. An agent ticks
its items with `check_item`. Ticking a check needs a note that says how it
was verified, and skipping any item needs a reason. Both stay on the card.
When only your checks are left, the refusal tells the agent to add a note
on what to look at, post a callout on the card and release it. You tick your checks in Herdr or
on the phone, or tell an agent to do them. The server never moves a card to
Done by itself: you drag it, or an agent finishes it.

The server works out two tags for each card. Nobody sets them.
- **Needs verification:** one of your checks is open, every to-do and
  agent check is closed, and an agent has held the card.
- **Decision:** the card has an open decision callout. A decision doesn't
  move the card.

Every card keeps a history: created, moved to another column, claimed,
released, archived, restored, and each item ticked, skipped or reopened,
with the time and who did it. Changes from the views are recorded as you.
Cards made before schema 7 start with an empty history.

Herdr and the phone show the count and the tags on each card, the
checklist and the history on the open card, and find cards by tag in
search.

## Callouts
A callout is a message an agent posts to you and then carries on. A note is
something you should know, and it is unread until it is marked read. A
decision is something only you can settle, and it stays open until it is
answered or closed. Each one records the agent's terminal address and,
when the work came from one, a card. Deleting the card keeps the callout.

They live in the `callouts` table and are read and changed through
`/callouts` in the REST API. `GET /cards/:id` lists a card's callouts next
to its notes. The rule that tells agents when to post one is
`extras/rules/callouts.md`.

A decision can carry `options`, a list of 2 to 6 short strings set when it is
posted. The views show the options as buttons, and the answer stays free
text, so you can still write anything else.

A decision with options can also set `multiple: true` when the user may pick
more than one. It is set when the decision is posted and never changes. The
desktop Inbox and the phone show a check box on each option and send the
chosen options, in the decision's order, joined with `, ` as the answer. The server refuses `multiple: true` on a note or on a decision
without options.

The server only stores an answer and doesn't tell the agent. Each view
sends it to the agent's terminal itself, as `Answer to your decision #<id>
"<title>": <answer>`. The desktop inbox does this with `hc send`, and the
phone queues it in its outbox.

## MCP
`config/skillshare.yaml` has one `mcp.servers.kanban` entry with the URL
`http://127.0.0.1:4317/mcp`. `skillshare sync` (run by `install.sh`) writes
it into Claude Code, Codex, OpenCode and Antigravity.

Tools: `list_projects`, `get_board`, `get_card`, `create_card`,
`create_cards`, `update_card`, `move_card`, `add_note`, `claim_card`,
`release_card`, `start_card`, `finish_card`, `set_priority`, `link_cards`,
`unlink_cards`, `archive_card`, `post_callout`, `close_callout`,
`create_feature`, `archive_feature`, `set_card_features`, `add_items`,
`check_item`. Agents can't delete anything, can't restore features, can't
edit or remove a checklist item, and can't create or change projects and
columns. Those are done in the view.

- `start_card` claims a card, moves it to In progress and adds a note in one
  call, then shows the card. `finish_card` adds a note, moves the card to
  the done column and releases it. Both refuse a card another agent holds.
  `start_card` uses the column named "In progress", or the column it is
  given, and leaves the card in place when there is none. Guessing the next
  column would go wrong on boards with a Backlog column.
  The "Start agent" brief on desktop and phone tells agents to use them, and
  the `done` rule says a card is closed before the work is reported done.
- `post_callout` posts a callout and answers with one line, then the
  agent's open decisions, at most five. `close_callout` closes a decision
  you answered in the chat. Callouts never appear in the card or board text
  agents read. `options` takes 2 to 6 strings for a decision,
  `multiple` takes a boolean for a decision with options.
- `get_card` takes one card or a list of up to 20. `create_cards` makes up
  to 30 cards with the `needs` links between them.
- `create_card` and `create_cards` take `features`. When `finish_card`
  finishes a feature's last open card, its reply tells the agent to propose
  a close-out of the feature's folder and then archive the feature. Cards
  dragged to Done in a view get no such line; the views show the state.
- `create_card` and `create_cards` take `items`, and `add_items` adds more
  to a card. `check_item` ticks, skips or reopens one item by its number.
  `get_card` shows the checklist with each item's number. `finish_card` is
  refused while an item is open and names the open ones.
- Replies are short markdown, not JSON. `get_board` leaves out the cards in
  done columns unless it is called with `done: true`. Writes answer with one
  line. The REST API that Herdr and the phone use still answers with JSON.
  Replies carry no `structuredContent` copy, because we can't tell which
  copy a client shows the model.
- The exact layouts are in the
  [contract](../../docs/contracts/kanban.md#reply-layout).

An agent on another machine can't reach this server, because it only
listens on this computer.

## Tests
```sh
cd extras/kanban && node --test
```
They use an in-memory database or a temp folder and a free port. They also
cover `hd-kanban/graph.js`, which works out the order of linked cards.

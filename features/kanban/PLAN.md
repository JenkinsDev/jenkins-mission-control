# Kanban

## Goal
A third Herdr view for project management, next to Inbox and Workspace.
Projects hold columns, columns hold cards, cards hold notes. Agents read and
update the same boards through MCP, and an agent can be started from a card.

## Approach
- `extras/kanban/` is a local Node server. It is the only writer of the data
  and serves two things from one store: a REST API for the Herdr mod and an
  MCP endpoint at `/mcp` for agents. The contract is in
  [docs/contracts/kanban.md](../../docs/contracts/kanban.md).
- `extras/herdr-app/layouts/kanban.json` and the mod `hd-kanban` are the
  view. `hd-bar` gets a third switch entry and ⌘3.
- The MCP server is one entry in `config/skillshare.yaml`, which skillshare
  writes into Claude Code, Codex, OpenCode and Antigravity.
- DeepSeek V4.1 Flash delegates implement against the contract. I review
  every diff, rerun the tests and run the server for real.

## Decisions
- **SQLite for storage** (user's choice), through Node 24's built-in
  `node:sqlite`. Rejected: one JSON file per project, which I recommended
  for being readable by hand.
- **Herdr starts the server** (user's choice). `hd-bar` is on all three
  views, so it starts the server as soon as any of them shows, and agents
  started from the Inbox find the MCP running. `hd-kanban` has the same
  start code for its retry button. Rejected: a launchd agent from
  `install.sh`, and starting it by hand.
- **The server runs as an hc terminal** named `mc-kanban`, started with
  `hc run --bg --no-parent`. Its log is readable in Herdr, and the unique
  name plus the port make a second copy exit at once.
- **Start agent opens the New dialog prefilled** (user's choice) with the
  project's folder and a first message built from the card. Rejected: one
  click with a default agent per project.
- **No design rounds** (user's choice). The view follows the Inbox's card
  style and the Indigo theme, with no usage meters.
- **Live updates by long poll.** The mod waits on `GET /changes?since=<rev>`.
  Rejected: watching the data folder, because SQLite writes its WAL file
  often and for reasons that aren't data changes.
- **Agents can't delete.** MCP has archive for cards and nothing for
  deleting projects, columns, cards or notes. Deleting is in the view only.
- **Stale card edits are refused.** A card edit carries the `rev` it was
  based on, and the server answers 409 when the card has moved on. Moves
  and notes don't need a `rev`.
- **No npm dependencies.** The MCP endpoint is a small stateless JSON-RPC
  handler written here. Rejected: the official `@modelcontextprotocol/sdk`,
  which I first recommended. It pulls in express, hono, jose and a dozen
  more packages for five JSON-RPC methods, and would add an `npm install`
  step. The handler is checked live against each client instead.
- **Card ids are the project key and a number** (`MC-12`). The key is fixed
  when the project is made.

## Scope
In scope: projects, columns, cards, notes, drag between columns, archive,
MCP tools, starting an agent from a card, the agent's link on its card.

Out of scope: agents on other machines (they can't reach this computer's
`127.0.0.1`), due dates, labels, assignees, search, attachments, Linux and
Windows start-up differences.

## Docs
- `docs/setup/kanban.md` (new): the server, the data, the MCP entry.
- `docs/setup/herdr.md`: the Kanban view, `hd-kanban`, ⌘3.
- `docs/INDEX.md`, `README.md`.

## Status
IN PROGRESS

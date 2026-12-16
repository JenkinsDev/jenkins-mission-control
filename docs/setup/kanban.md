# Kanban

Projects with columns, cards and notes, shown in Herdr's Kanban view (⌘3)
and open to every agent through MCP.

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

## Data
One SQLite file, `~/.local/state/mission-control/kanban/kanban.db`, in WAL
mode. It is not in the repo and not synced. Back it up by copying the
folder while the server is stopped, or with `sqlite3 kanban.db ".backup
copy.db"` while it runs.

The server never deletes or recreates a database. It refuses to start on a
file that isn't a database or that a newer version wrote. When it opens a
version 1 database it first saves a copy as `kanban.db.v1-<time>` in the
same folder, then upgrades it. A server from before the upgrade can't open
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
  hold anything up. A column named "Done" starts that way.
- A column that still holds cards can only be deleted by naming the column
  that takes them. A project keeps at least one column.
- An archived project refuses changes until it is restored. It can be
  deleted as it is.

## MCP
`config/skillshare.yaml` has one `mcp.servers.kanban` entry with the URL
`http://127.0.0.1:4317/mcp`. `skillshare sync` (run by `install.sh`) writes
it into Claude Code, Codex, OpenCode and Antigravity.

Tools: `list_projects`, `get_board`, `get_card`, `create_card`,
`update_card`, `move_card`, `add_note`, `claim_card`, `release_card`,
`set_priority`, `link_cards`, `unlink_cards`, `archive_card`. `get_card`
also lists the unfinished cards a card waits on. Agents can't delete anything and can't create or change
projects and columns. Those are done in the view.

An agent on another machine can't reach this server, because it only
listens on this computer.

## Tests
```sh
cd extras/kanban && node --test
```
They use an in-memory database or a temp folder and a free port. They also
cover `hd-kanban/graph.js`, which works out the order of linked cards.

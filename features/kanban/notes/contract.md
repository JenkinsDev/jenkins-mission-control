# Kanban contract

The server, the Herdr mod and the MCP tools all follow this page. If the
code needs something this page doesn't say, stop and ask; don't invent it.

## Process
- `node extras/kanban/server.mjs`. Node 24, ES modules, no npm dependencies.
- Listens on `127.0.0.1` only. Port from `MC_KANBAN_PORT`, default `4317`.
- Data folder from `MC_KANBAN_DATA`, default
  `~/.local/state/mission-control/kanban`. Created if missing. The database
  is `kanban.db` inside it.
- If the port is taken, print one line to stderr saying so and exit with
  code 0 when `GET /health` on that port answers with `name: "mc-kanban"`
  (another copy is running), else exit with code 1.
- SIGINT and SIGTERM close the server and the database, then exit 0.
- Logs one line per mutation to stdout: time, method, path, status.

## Files
```
extras/kanban/
  package.json       name mc-kanban, private, type module, version, scripts.test = "node --test"
  server.mjs         entry: reads env, opens the store, starts HTTP, signals
  src/store.mjs      SQLite and every rule about the data. No HTTP in here.
  src/errors.mjs     KanbanError(code, message) and the code -> HTTP status table
  src/validate.mjs   input checks shared by REST and MCP
  src/http.mjs       REST routes, request guards, long poll
  src/mcp.mjs        JSON-RPC handler and the tool table
  test/store.test.mjs
  test/http.test.mjs
  test/mcp.test.mjs
  README.md
```
`src/store.mjs` exports `openStore(path)` returning an object with one
method per operation below. REST and MCP call those methods and nothing
else touches the database. Tests open the store on `:memory:` or a temp
folder and start the HTTP server on port 0.

## Data
SQLite through `node:sqlite` (`DatabaseSync`). On open: `PRAGMA
journal_mode = WAL`, `PRAGMA foreign_keys = ON`, `PRAGMA busy_timeout =
3000`. Every mutation runs in one transaction (`BEGIN IMMEDIATE`) and
bumps the global `rev` in the same transaction.

```sql
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
-- rows: schema_version = '2', rev = '0'

CREATE TABLE projects (
  id          TEXT PRIMARY KEY,           -- the key, e.g. 'MC'
  name        TEXT NOT NULL,
  folder      TEXT,                       -- absolute path or NULL
  next_number INTEGER NOT NULL DEFAULT 1,
  archived_at INTEGER,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE TABLE columns (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  position   INTEGER NOT NULL,
  done       INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE cards (
  id          TEXT PRIMARY KEY,           -- '<project id>-<number>', e.g. 'MC-12'
  project_id  TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  column_id   INTEGER NOT NULL REFERENCES columns(id),
  position    INTEGER NOT NULL,
  title       TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  agent       TEXT,                       -- hc terminal address or NULL
  rev         INTEGER NOT NULL DEFAULT 1, -- bumps when title or description change
  archived_at INTEGER,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL,
  priority    INTEGER                     -- 0 urgent, 1 high, 2 normal, 3 low, or NULL
);
CREATE TABLE links (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  kind      TEXT NOT NULL,                -- 'needs' (from needs to) or 'with'
  from_card TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  to_card   TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  UNIQUE (kind, from_card, to_card)       -- a 'with' pair is stored in id order
);
CREATE TABLE notes (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  card_id    TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  author     TEXT NOT NULL,
  body       TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX cards_by_column ON cards(column_id, position);
CREATE INDEX notes_by_card ON notes(card_id, id);
CREATE INDEX links_by_target ON links(to_card);
```
Times are milliseconds since the epoch.

A version 1 database is copied to `kanban.db.v1-<ms>` and then upgraded in
one transaction. Columns named "Done" get `done = 1`.

If `schema_version` is higher than this code knows, refuse to start with a
clear message and leave the file alone. If the file is not a database or
fails `PRAGMA quick_check`, do the same. Never delete or recreate a
database that exists.

### Rules
- **Project id** is its key: `^[A-Z][A-Z0-9]{1,5}$`, unique, never changes.
  When a project is created without a key, derive one from the name: the
  first letters of its first words, upper-cased, letters and digits only,
  at least 2 characters (pad from the first word's next letters; if the
  name has no letters use `P`), then add a digit suffix from 2 upward while
  the key is taken. `Mission Control` gives `MC`, a second one `MC2`.
- **Card numbers** come from the project's `next_number`, which only goes
  up. A deleted card's id is never reused.
- **Positions** are dense, starting at 0, within a project's columns and
  within a column's unarchived cards. Every insert, move, archive and delete
  renumbers the affected lists in the same transaction. Archived cards keep
  their `column_id` and have no place in the order; when a card is
  unarchived it goes to the end of its column.
- A new project gets three columns: `To do`, `In progress`, `Done`.
- A new column goes last. A new card goes to the end of its column unless
  a position is given.
- A position past the end means the end. A negative position is invalid.
- A card moves only between columns of its own project.
- Deleting a column that holds cards (archived ones included) needs a
  target column of the same project; the cards go to the end of the target
  in their old order. Without a target it is a `conflict`. A project's last
  column can't be deleted.
- Archiving a project hides it from the default list. Its cards stay as
  they are. Mutations inside an archived project are refused as `conflict`
  until it is unarchived.
- `priority` is `urgent`, `high`, `normal`, `low` or null in every answer and
  request.
- A link joins two different, unarchived cards of one project. A repeated
  link, and one that would make cards wait for each other, is a `conflict`.
  Cards joined by `with` count as one card in that check. Links go away with
  either card.
- `agent` is free text up to 64 characters. Setting it to the value it
  already has is fine. An archived card's `agent` is cleared.

### Limits
Strings are trimmed before the check, except description and note body,
which only lose trailing whitespace.

| Field | Rule |
|---|---|
| project name, column name | 1 to 80 characters, no line breaks |
| column name | unique in its project, compared without case |
| project folder | absolute path (starts with `/`), up to 1024 characters, or null |
| card title | 1 to 200 characters, no line breaks |
| card description | up to 20000 characters |
| note body | 1 to 20000 characters |
| note author | 1 to 64 characters, no line breaks |
| columns per project | 20 |
| request body | 256 KiB |

Unknown fields in a request body are `invalid`. Wrong types are `invalid`.

## Errors
Every failure is `KanbanError` with one of these codes:

| Code | HTTP | Meaning |
|---|---|---|
| `invalid` | 400 | the input breaks a rule above |
| `not_found` | 404 | no such project, column, card, note or route |
| `conflict` | 409 | stale `rev`, taken key or name, non-empty column, archived project |
| `too_large` | 413 | request body over the limit |
| `forbidden` | 403 | request guard refused it |
| `internal` | 500 | anything unexpected; the message is generic, the detail goes to stderr |

REST error body: `{"error":{"code":"conflict","message":"..."}}`. Messages
are plain sentences a person or an agent can act on, such as `Card MC-12
changed since you read it. Read it again and retry.`

## REST
JSON in and out, `content-type: application/json; charset=utf-8`.

### Request guards (every route, `/mcp` included)
- The `Host` header must be `127.0.0.1:<port>` or `localhost:<port>`, else
  `forbidden`. This blocks DNS rebinding.
- If an `Origin` header is present the request is `forbidden`. Browsers
  send it; the mod and MCP clients don't.
- A request with a body must have `content-type: application/json`, else
  `invalid`.
- A body that isn't a JSON object is `invalid` (`/mcp` also accepts an
  array).

### Shapes
```
Project  { id, name, folder, archived, created_at, updated_at }
Column   { id, name, position, done }
Link     { id, kind, from, to }
CardSummary { id, column_id, position, title, agent, rev, notes, archived, updated_at, priority }
             notes is the count; has_description: boolean is included too
Card     CardSummary without `notes` count, plus { project_id, description, created_at,
         links: [Link], notes: [Note] }   (oldest note first)
Note     { id, author, body, created_at }
Board    { project: Project, columns: [Column & { cards: [CardSummary] }], links: [Link], rev }
           columns and cards in position order; archived cards left out
           unless ?archived=1, where they come in a top-level `archived: [CardSummary]`
```
`archived` is a boolean made from `archived_at`. `rev` on a Board and in
`/health` and `/changes` is the global rev. `rev` on a card is the card's.

### Routes
| Method and path | Body | Answers |
|---|---|---|
| `GET /health` | | `{ name: "mc-kanban", version, rev }` |
| `GET /changes?since=<rev>` | | `{ rev }` at once if the global rev differs from `since`, else when it changes, or after 25 s with the unchanged rev. A missing or non-numeric `since` answers at once. |
| `GET /projects` | | `{ projects: [Project & { cards: <unarchived count> }], rev }`, by name. `?archived=1` includes archived ones. |
| `POST /projects` | `{ name, key?, folder? }` | 201 `Board` |
| `GET /projects/:id` | | `Board` |
| `PATCH /projects/:id` | `{ name?, folder?, archived? }` | `Project` |
| `DELETE /projects/:id` | | 204 |
| `POST /projects/:id/columns` | `{ name }` | 201 `Column` |
| `PATCH /columns/:id` | `{ name?, position?, done? }` | `Column` |
| `DELETE /columns/:id?move_to=<column id>` | | 204 |
| `POST /columns/:id/cards` | `{ title, description?, position?, priority? }` | 201 `Card` |
| `GET /cards/:id` | | `Card` |
| `PATCH /cards/:id` | `{ title?, description?, rev?, agent?, archived?, priority? }` | `Card` |
| `POST /cards/:id/move` | `{ column_id, position? }` | `Card` |
| `DELETE /cards/:id` | | 204 |
| `POST /cards/:id/notes` | `{ author, body }` | 201 `Note` |
| `POST /links` | `{ kind, from, to }` | 201 `Link` |
| `DELETE /links/:id` | | 204 |
| `PATCH /notes/:id` | `{ body }` | `Note` |
| `DELETE /notes/:id` | | 204 |

- `PATCH /cards/:id` with `title` or `description` requires `rev`, and it
  must equal the card's current `rev`, else `conflict`. `agent`,
  `priority` and `archived` alone need no `rev`. A patch that changes nothing still
  answers 200 and doesn't bump any rev.
- `PATCH` with an empty body is `invalid`.
- Project ids in paths are matched without case (`mc` finds `MC`), and so
  are card ids.
- An unknown path is `not_found`; a known path with the wrong method is
  405 with an `Allow` header.
- When the server shuts down, open `/changes` requests are answered with
  the current rev first.

## MCP
`POST /mcp`, Streamable HTTP in stateless mode: no sessions, no SSE, every
answer is `application/json`. `GET /mcp` and `DELETE /mcp` answer 405.

- Handles `initialize`, `notifications/initialized` (and any other
  notification: 202 with no body), `ping`, `tools/list`, `tools/call`.
  Anything else is JSON-RPC error `-32601`. Bad JSON is `-32700`, a bad
  envelope `-32600`. A batch array is answered with an array.
- `initialize` answers with the client's `protocolVersion` when it is one
  of `2025-11-25`, `2025-06-18`, `2025-03-26`, `2024-11-05`, else with
  `2025-06-18`; `capabilities: { tools: {} }`; `serverInfo: { name:
  "mc-kanban", version }`; and `instructions` (below).
- A tool failure is a normal result with `isError: true` and the
  `KanbanError` message as text. A success is the JSON of the result as
  one text block, plus the same object as `structuredContent`.
- Tool input is checked against the tool's schema by `validate.mjs`:
  missing, unknown or wrong-typed arguments are `invalid`.

`instructions`: `Kanban boards for this machine's projects. Cards are
named like MC-12. Read a card before you change it. Add a note to a card
when you start, when you finish and when you are blocked. A card can
have a priority and links to other cards: before you start one, check
waiting_on in get_card for cards that should be finished first.`

### Tools
Projects are named by id (`MC`). Columns are named by their name, matched
without case, or by numeric id. Cards by id (`MC-12`).

| Tool | Arguments | Returns |
|---|---|---|
| `list_projects` | | `{ projects: [{ id, name, folder, cards }] }` (unarchived) |
| `get_board` | `project` | `Board` |
| `get_card` | `card` | `Card`, plus `project: { id, name, folder }` `column: <name>` and `waiting_on: [<unfinished card ids>]` |
| `create_card` | `project`, `title`, `column?`, `description?`, `priority?` | `Card`. Without `column`, the first column. |
| `update_card` | `card`, `rev`, `title?`, `description?` | `Card`. At least one of title and description. |
| `move_card` | `card`, `column`, `position?` | `Card` |
| `add_note` | `card`, `body`, `author` | `Note` |
| `claim_card` | `card`, `agent` | `Card`. Sets the card's agent. `agent` is the caller's `$HC_TERMINAL_ID`. |
| `release_card` | `card` | `Card`. Clears the card's agent. |
| `set_priority` | `card`, `priority` (or `none`) | `Card` |
| `link_cards` | `card`, `kind` (`needs` or `goes_with`), `other` | `Link` |
| `unlink_cards` | `card`, `kind`, `other` | `Card` |
| `archive_card` | `card` | `Card` |

There are no tools that delete anything, and none that create, rename or
archive projects or columns. Each tool has a one-sentence description and
a JSON Schema with `additionalProperties: false`. The three read tools
carry `annotations: { readOnlyHint: true }`.

## Tests
`node --test` in `extras/kanban`. They cover at least:
- key derivation and collisions; card numbering never reuses an id;
- positions stay dense after every kind of insert, move, archive, unarchive
  and delete, including a move within one column in both directions;
- moving to another project's column is refused;
- deleting a column with and without `move_to`, and the last column;
- the `rev` rule on card edits, and that a no-op patch bumps nothing;
- an archived project refuses mutations;
- every limit in the table, at the limit and one past it;
- the request guards (Host, Origin, content type, body size, bad JSON);
- `/changes` answering at once on a stale `since` and waking on a mutation;
- the port-taken exit path;
- reopening the database keeps the data; a higher `schema_version` and a
  garbage file are refused without changing the file;
- MCP: initialize version negotiation, tools/list, every tool once, a tool
  error as `isError`, a notification answered 202, a batch, unknown method.

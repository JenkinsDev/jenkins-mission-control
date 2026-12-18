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
  src/format.mjs     the markdown the MCP tools answer with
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
-- rows: schema_version = '6', rev = '0'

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
CREATE TABLE callouts (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  kind       TEXT NOT NULL,                -- 'note' or 'decision'
  agent      TEXT NOT NULL,                -- hc terminal address of the agent that posted it
  card_id    TEXT REFERENCES cards(id) ON DELETE SET NULL,
  title      TEXT NOT NULL,
  body       TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  read_at    INTEGER,
  closed_at  INTEGER,                      -- decisions only
  answer     TEXT,                         -- the user's answer to a decision
  options    TEXT,                         -- decisions only: a JSON array of the choices, or null
  multiple   INTEGER NOT NULL DEFAULT 0    -- 1 when more than one option can be picked
);
CREATE TABLE features (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id  TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  slug        TEXT NOT NULL,              -- the folder name under features/, never changes
  title       TEXT NOT NULL,
  archived_at INTEGER,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL,
  UNIQUE (project_id, slug)
);
CREATE TABLE card_features (
  card_id    TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  feature_id INTEGER NOT NULL REFERENCES features(id) ON DELETE CASCADE,
  PRIMARY KEY (card_id, feature_id)
);
CREATE INDEX cards_by_column ON cards(column_id, position);
CREATE INDEX notes_by_card ON notes(card_id, id);
CREATE INDEX links_by_target ON links(to_card);
CREATE INDEX callouts_by_agent ON callouts(agent, id);
CREATE INDEX callouts_by_card ON callouts(card_id, id);
CREATE INDEX card_features_by_feature ON card_features(feature_id);
```
Times are milliseconds since the epoch.

A version 1 database is copied to `kanban.db.v1-<ms>` and then upgraded in
one transaction. Columns named "Done" get `done = 1`.

A version 2 database is copied to `kanban.db.v2-<ms>` and then upgraded in
one transaction. Version 3 adds the `callouts` table and its indexes.

A version 3 database is copied to `kanban.db.v3-<ms>` and then upgraded in
one transaction. Version 4 adds the `options` column to `callouts`, null
on every existing row.

A version 4 database is copied to `kanban.db.v4-<ms>` and then upgraded in
one transaction. Version 5 adds the `multiple` column to `callouts`, 0 on
every existing row.

A version 5 database is copied to `kanban.db.v5-<ms>` and then upgraded in
one transaction. Version 6 adds the `features` and `card_features` tables
and the `card_features_by_feature` index. No existing row changes.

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
- **A callout** is a message an agent posts to the user and then carries
  on. A `note` is something the user should know. A `decision` is something
  only the user can settle, and it is open until it is closed. Callouts
  belong to the machine, and a card is optional. Deleting the card keeps
  the callout and clears its card. Callouts are allowed in archived
  projects and on archived cards.
- A decision can carry `options`, the choices the user picks from. They
  are set when it is posted and never change. `options` on a note is
  `invalid`. The answer stays free text: a view sends the chosen option's
  text as the answer, and the user can still write anything else. The
  body explains the choices; it doesn't need to list them again.
- A decision with `options` can set `multiple: true`, so the user can pick
  more than one. A view then sends the chosen options' text joined with
  `, ` as the answer. `multiple` is set when it is posted and never changes.
  `multiple: true` without `options`, or on a note, is `invalid`.
- Only a decision can be closed or answered. Doing either to a note is
  `invalid`. An answer closes the decision. Closing or answering also marks
  it read. A closed decision can't be answered or reopened: an answer is a
  `conflict`, and `closed: false` is `invalid`.
- A callout is **pending** while the user still has something to do with
  it: a decision that is open, or a note that is unread.
- **A feature** is a piece of work in one project, named by its `slug`,
  which is the folder name under `features/`. The slug is unique in its
  project, archived features included, and never changes. The title can be
  changed. Agents and MCP tools name a feature by its slug inside a
  project; REST routes use its numeric id.
- A card belongs to any number of features of its own project. A card's
  features are always set as a whole list, which replaces the old one.
  Slugs are looked up in the card's project, so another project's feature
  is an unknown slug. An unknown slug is `not_found` and an archived one is
  `conflict`. Duplicates in the list count once. Setting features needs no
  `rev` and doesn't bump the card's `rev`; it changes the card's
  `updated_at`.
- Archiving a feature hides it from the board and from every card's
  `features`, but keeps its links. Setting a card's list leaves links to
  archived features alone, so restoring a feature brings its cards back.
  Deleting a feature removes its links. Feature mutations, and setting a
  card's features, are refused in an archived project like any other
  mutation. Setting features on an archived card is allowed.
- A feature's **state** is worked out by the server from its unarchived
  cards:
  - `no_cards`: it has none.
  - `nothing_left`: every one is in a done column.
  - `stale`: at least one is open (not in a done column) and
    `last_activity` is more than 7 days (604800000 ms) ago.
  - `active`: anything else.

  `last_activity` is the latest of those cards' `updated_at` and their
  notes' `created_at`, or null when it has no cards. Adding a note doesn't
  change a card's `updated_at`, which is why notes are read too.

### Limits
Strings are trimmed before the check, except description, note body,
callout body and callout answer, which only lose trailing whitespace.

| Field | Rule |
|---|---|
| project name, column name | 1 to 80 characters, no line breaks |
| column name | unique in its project, compared without case |
| project folder | absolute path (starts with `/`), up to 1024 characters, or null |
| card title | 1 to 200 characters, no line breaks |
| card description | up to 20000 characters |
| note body | 1 to 20000 characters |
| note author | 1 to 64 characters, no line breaks |
| callout agent | 1 to 64 characters, no line breaks |
| callout title | 1 to 200 characters, no line breaks |
| callout body | up to 20000 characters |
| callout answer | 1 to 20000 characters |
| callout options | 2 to 6 choices, decisions only; each 1 to 160 characters, no line breaks, unique without case |
| callout multiple | boolean; `true` only on a decision with options |
| columns per project | 20 |
| feature slug | kebab-case: lowercase letters and digits in words joined by single `-`, 1 to 60 characters |
| feature title | 1 to 200 characters, no line breaks |
| features per project | 200, archived ones included |
| features per card | 10 unarchived |
| request body | 256 KiB |

Unknown fields in a request body are `invalid`. Wrong types are `invalid`.

## Errors
Every failure is `KanbanError` with one of these codes:

| Code | HTTP | Meaning |
|---|---|---|
| `invalid` | 400 | the input breaks a rule above |
| `not_found` | 404 | no such project, column, card, note, callout, feature or route |
| `conflict` | 409 | stale `rev`, taken key, name or slug, non-empty column, archived project or feature, answer to a closed decision |
| `too_large` | 413 | request body over the limit |
| `forbidden` | 403 | request guard refused it |
| `internal` | 500 | anything unexpected; the message is generic, the detail goes to stderr |

REST error body: `{"error":{"code":"conflict","message":"..."}}`. Messages
are plain sentences a person or an agent can act on, such as `Card MC-12
changed since you read it. Read it again and retry.`

The feature messages:

| Case | Code | Message |
|---|---|---|
| slug not kebab-case or too long | `invalid` | `Feature slug must be kebab-case, 1 to 60 characters, like phone-backgrounds.` |
| slug taken by a feature | `conflict` | `Feature x already exists in project MC.` |
| slug taken by an archived feature | `conflict` | `Feature x already exists in project MC but is archived. Ask the user to restore it from the board's Features list instead of creating it again.` |
| 201st feature | `invalid` | `A project can have at most 200 features, archived ones included.` |
| unknown slug on a card | `not_found` | `Feature x was not found in project MC. Create it with create_feature first.` |
| archived slug on a card | `conflict` | `Feature x in project MC is archived. Ask the user to restore it before adding cards to it.` |
| 11 features on a card | `invalid` | `A card can be in at most 10 features.` |
| features not a list of strings | `invalid` | `Card features must be a list of feature slugs.` |
| unknown feature id | `not_found` | `Feature 7 was not found.` |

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
CardSummary { id, column_id, position, title, agent, rev, notes, archived, updated_at, priority, features }
             notes is the count; has_description: boolean is included too;
             features is the slugs of its unarchived features, by slug
Card     CardSummary without `notes` count, plus { project_id, description, created_at,
         links: [Link], notes: [Note], callouts: [Callout] }   (oldest first in both lists)
Note     { id, author, body, created_at }
Feature  { id, slug, title, archived, state, cards, open, last_activity, created_at, updated_at }
           state is no_cards, nothing_left, stale or active; cards is the ids of its
           unarchived cards in board order; open is how many of those are not in a
           done column; last_activity is ms or null
Callout  { id, kind, agent, card, title, body, created_at, read_at, closed_at, answer, options, multiple }
           card is a card id or null; read_at, closed_at and answer are null until set;
           options is a list of strings on a decision posted with choices, else null;
           multiple is a boolean, false unless the decision was posted with multiple: true
Board    { project: Project, columns: [Column & { cards: [CardSummary] }], links: [Link],
           features: [Feature], rev }
           columns and cards in position order; archived cards left out
           unless ?archived=1, where they come in a top-level `archived: [CardSummary]`;
           features are the unarchived ones, by slug; archived features come only
           with ?archived=1, in a top-level `archived_features: [Feature]`, most
           recently changed first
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
| `PATCH /cards/:id` | `{ title?, description?, rev?, agent?, archived?, priority?, features? }` | `Card` |
| `POST /cards/:id/move` | `{ column_id, position? }` | `Card` |
| `DELETE /cards/:id` | | 204 |
| `POST /cards/:id/notes` | `{ author, body }` | 201 `Note` |
| `POST /links` | `{ kind, from, to }` | 201 `Link` |
| `DELETE /links/:id` | | 204 |
| `POST /projects/:id/features` | `{ slug, title }` | 201 `Feature` |
| `PATCH /features/:id` | `{ title?, archived? }` | `Feature` |
| `DELETE /features/:id` | | 204 |
| `PATCH /notes/:id` | `{ body }` | `Note` |
| `DELETE /notes/:id` | | 204 |
| `GET /callouts` | | `{ callouts: [Callout], rev }`, newest first. `?agent=<address>` and `?card=<card id>` narrow it, `?pending=1` keeps only pending ones, `?limit=<1 to 500>` caps it (default 100). |
| `POST /callouts` | `{ kind, agent, title, body?, card?, options?, multiple? }` | 201 `Callout` |
| `PATCH /callouts/:id` | `{ read?, closed?, answer? }` | `Callout` |
| `POST /callouts/read` | `{ agent? }` | `{ read: <how many changed> }`. Marks every unread callout read, or every one from that agent. |

- `PATCH /cards/:id` with `title` or `description` requires `rev`, and it
  must equal the card's current `rev`, else `conflict`. `agent`,
  `priority`, `archived` and `features` alone need no `rev`. A patch that changes nothing still
  answers 200 and doesn't bump any rev.
- `PATCH` with an empty body is `invalid`.
- `PATCH /callouts/:id`: `read` is a boolean and can go both ways.
  `closed` can only be `true`. `answer` is a string. A patch that changes
  nothing still answers 200 and doesn't bump the rev.
- `features` on `PATCH /cards/:id` is a list of slugs that replaces the
  card's unarchived features (see Rules). `[]` clears them.
- `PATCH /features/:id` with `archived: false` restores a feature. A patch
  that changes nothing still answers 200 and doesn't bump the rev. Renaming
  or archiving changes the feature's `updated_at`.
- An unknown `card` in `POST /callouts` or in `?card=` is `not_found`. A
  `limit` or `pending` that isn't as described is `invalid`.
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
  `KanbanError` message as text. A success is one markdown text block, laid
  out as below. There is no `structuredContent`, because the tools declare
  no `outputSchema` and agents are the only readers. The REST API keeps
  JSON.
- Tool input is checked against the tool's schema by `validate.mjs`:
  missing, unknown or wrong-typed arguments are `invalid`.

`instructions`: `Kanban boards for this machine's projects. Cards are
named like MC-12. When you work from a card, call start_card before you
begin and finish_card when the work is done, giving your $HC_TERMINAL_ID
as the agent. Add a note with add_note when you are blocked. Check
"Waiting on" in the card for cards that should be finished first. When the
user needs to know something or has to decide something and you are
carrying on, post it with post_callout. When you make a features/<slug>/
folder, record it with create_feature and give its cards that slug.`

### Tools
Projects are named by id (`MC`). Columns are named by their name, matched
without case, or by numeric id. Cards by id (`MC-12`).

| Tool | Arguments | Returns |
|---|---|---|
| `list_projects` | | Project list (unarchived) |
| `get_board` | `project`, `done?` | Board. Cards in done columns are left out unless `done` is true. |
| `get_card` | `card` or `cards` (1 to 20 ids) | Card, or each card in turn. Exactly one of the two arguments. |
| `create_card` | `project`, `title`, `column?`, `description?`, `priority?`, `features?` (slugs) | `Created MC-3 in To do.` Without `column`, the first column. |
| `create_cards` | `project`, `cards` (1 to 30 of `{ title, description?, priority?, column?, needs?, features? }`) | One line per card, then one per link. |
| `update_card` | `card`, `rev`, `title?`, `description?` | `Updated MC-3 (rev 4).` At least one of title and description. |
| `move_card` | `card`, `column`, `position?` | `Moved MC-3 to In progress.` |
| `add_note` | `card`, `body`, `author` | `Added a note to MC-3.` |
| `claim_card` | `card`, `agent` | `MC-3 is claimed by t9.` `agent` is the caller's `$HC_TERMINAL_ID`. |
| `release_card` | `card` | `Released MC-3.` |
| `start_card` | `card`, `agent`, `note`, `column?` | `Started MC-3: claimed by t9, moved to In progress, note added.` then the card. |
| `finish_card` | `card`, `agent`, `note`, `column?` | `Finished MC-3: note added, moved to Done, released.` |
| `set_priority` | `card`, `priority` (or `none`) | `MC-3 priority is high.` or `MC-3 has no priority.` |
| `link_cards` | `card`, `kind` (`needs` or `goes_with`), `other` | `MC-3 now needs MC-1.` or `MC-3 now goes with MC-1.` |
| `unlink_cards` | `card`, `kind`, `other` | `MC-3 no longer needs MC-1.` or `MC-3 no longer goes with MC-1.` |
| `archive_card` | `card` | `Archived MC-3.` |
| `create_feature` | `project`, `slug`, `title` | `Created feature phone-backgrounds in MC.` |
| `archive_feature` | `project`, `slug` | `Archived feature phone-backgrounds.` or `Feature phone-backgrounds is already archived.` |
| `set_card_features` | `card`, `features` (0 to 10 slugs) | `MC-3 is in feature-records, phone-backgrounds.` (slugs sorted) or `MC-3 is in no features.` |
| `post_callout` | `agent`, `kind` (`note` or `decision`), `title`, `body?`, `card?`, `options?` (2 to 6 strings), `multiple?` (boolean) | `Posted decision #12.` then the agent's open decisions (below). |
| `close_callout` | `callout` (its number) | `Closed #12.` |

There are no tools that delete anything, none that create, rename or
archive projects or columns, and none that rename or restore features. The
views do those. Each tool has a one-sentence description and
a JSON Schema with `additionalProperties: false`. The three read tools
carry `annotations: { readOnlyHint: true }`.

#### start_card
Checks first, changes nothing when a check fails: the card exists and isn't
archived, its project isn't archived, `column` (if given) exists, and the
card has no agent or has this `agent`. A card claimed by another agent is
`conflict`: `MC-3 is claimed by t4. Use claim_card to take it over.` Then it
sets the agent, moves the card to `column`, or else to a column named "In
progress" (without case), or leaves it in place when there is none, and adds
`note` with `agent` as the author. It answers with the summary line, a blank
line, and the card as `get_card` shows it. The summary leaves out the move
when the card didn't move.

#### finish_card
Same checks, except that a card claimed by another agent is also `conflict`.
The target is `column`, or else the project's first done column; a project
with neither is `invalid`: `Project MC has no done column. Name one with
column.` Then it adds `note` with `agent` as the author, moves the card and
clears its agent.

After the summary line, for each of the card's features whose state is
now `nothing_left`, by slug, it adds a blank line and then one line each:
```
Finished MC-3: note added, moved to Done, released.

That was the last open card of phone-backgrounds. Propose a close-out of features/phone-backgrounds/ to the user, and archive the feature with archive_feature when it's done.
```
A card in two finished features gets two lines, one per feature. Nothing
is added when the card was moved to a column that isn't a done column, or
when other cards of the feature are still open. Cards dragged to a done
column in a view get no such line; the views show the state instead.

#### post_callout and close_callout
`post_callout` answers `Posted note #12.` or `Posted decision #12.`. When
the agent has open decisions, this one included, a blank line follows and
then the list, oldest first and at most five, with `and 2 more` on a last
line when there are more:
```
Posted decision #12.

Your open decisions:
- #9 Which backup destination to use
- #12 Keep or drop the replay code
```
`close_callout` is for a decision the user answered in the chat. A note is
`invalid`: `Callout 12 is a note. Only decisions are closed.` A decision
that is already closed is not an error: `#12 is already closed.`

Callouts never appear in the card or board text below. They are for the
user, and the views read them through REST.

`start_card` ends its answer with one more line after the card: `Post a
callout with post_callout when the user needs to know or decide something
while you carry on.`

#### create_cards
Each item is checked like `create_card`. `features` on `create_card` and on
each item are checked before anything is created, as on
`set_card_features`, and set on the new card right after it is created. `needs` lists the cards the new card
waits on: an existing card id of the same project as a string, or an earlier
item of this call as its 1-based position (an integer). Every title, column,
priority, description and `needs` entry is checked before anything is
created. Then the cards are created in order and the links added. If a link
is refused after that (a loop), the answer is `isError` and names what was
already done: `Created MC-4, MC-5. Then: <message>`.

### Reply layout
Times are the server's local time as `YYYY-MM-DD HH:MM`.

Project list, one line per project:
```
- MC Mission Control, 27 cards, /Users/me/code/mc
```
(the folder is left out when there is none; `No projects.` when empty)

Board:
```
# MC Mission Control
Folder: /Users/me/code/mc

## Features (3)
- feature-records Feature records on the board (active, 2 open)
- phone-backgrounds Phone backgrounds (nothing left)
- sync-rewrite Sync rewrite (stale, 1 open)

## To do (2)
- MC-15 Decide on Firebase [normal] (features: sync-rewrite)
- MC-16 Phone notifications [high] @t9 (features: feature-records) needs MC-15, goes with MC-17

## Done (21, done column, not shown)
```
A card line is `- <id> <title>`, then ` [<priority>]` when set,
` @<agent>` when claimed, ` (features: <slugs>)` when it has any,
` needs <ids>` for its unfinished needs, and
` goes with <ids>`, separated by commas after the first. An empty column
shows `## Name (0)` and nothing under it. With `done: true` the done column
lists its cards like the others, with `(21, done column)`.

The Features section lists the unarchived features by slug, as
`- <slug> <title> (<state>)`, where the state is written `active`,
`stale`, `nothing left` or `no cards yet`, followed by `, <n> open` when
`n` is above 0. The section is left out when the project has no features.

Card:
```
# MC-16 Phone notifications
Project: MC Mission Control
Folder: /Users/me/code/mc
Column: In progress
Priority: high
Agent: t9
Features: feature-records
Waiting on: MC-15
Needs: MC-15
Goes with: MC-17
Needed by: MC-18
Archived
rev: 3

<description>

## Notes (2)
- t9, 2026-12-17 10:04: Started on the bridge side.
- t9, 2026-12-17 11:30: First line of a longer note
  and the rest indented by two spaces.
```
Lines with nothing to say (no folder, priority, agent, features, links, not archived)
are left out. `rev` and `Column` are always there. The description and the
notes section are left out when empty. With `cards`, the cards are joined by
a line holding `---`.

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
  error as `isError`, a notification answered 202, a batch, unknown method;
  the reply layouts; hidden done cards; `get_card` with a list;
  `start_card` and `finish_card` including their refusals; `create_cards`
  with links between new and existing cards, and a refused link;
- features: the 5 to 6 upgrade; create, rename, archive, restore, delete;
  every feature refusal and limit; a card's list replacing the old one and
  keeping archived links; all four states and `last_activity` reading
  notes; the board and card shapes and routes; the feature tools; the
  `finish_card` line only when the last open card is finished, once per
  feature.

# mc-kanban

Local kanban server for Mission Control. It stores projects, columns, cards and notes in SQLite, serves the REST API used by the Herdr mod, and exposes an MCP endpoint at `/mcp` for agents. It uses only Node 24 built-ins and has no npm dependencies.

## Run

```sh
node extras/kanban/server.mjs
```

The server listens on `127.0.0.1` only. If the port is already taken by another `mc-kanban` server, it prints a line to stderr and exits with code 0. Otherwise it exits with code 1.

## Environment

- `MC_KANBAN_PORT`: port to listen on. Defaults to `4317`.
- `MC_KANBAN_DATA`: folder for the database. Defaults to `~/.local/state/mission-control/kanban`. The folder is created if it is missing.

## Data

The SQLite database is `kanban.db` inside the data folder. WAL mode is on. The server creates the schema on first start and refuses to open a file that is not a valid database or has a newer `schema_version`.

## Tests

```sh
cd extras/kanban && node --test
```

The tests open the store in memory or in temporary folders and bind HTTP servers to port 0. They never use the default data folder or port 4317.

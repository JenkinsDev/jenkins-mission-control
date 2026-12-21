# Mobile contract

The bridge, the transcript readers and the app all follow this page. If the
code needs something it doesn't say, stop and ask.

## Ground rules
- Bridge: Node 24, ES modules (`.mjs`), no TypeScript. Dependencies: `ws` and
  `qrcode-terminal` only. Tests: `node --test`, next to nothing live.
- App: TypeScript, Expo SDK 58, Android.
- `hc` protocol: run `hc schema`, and read
  https://raw.githubusercontent.com/herdrdev/herdr-core/master/schema/README.md
  (a copy is in the path your brief gives). The installed core is 0.1.23. Its
  features are framed, attach, events, status, shell, resize_notifications,
  automatic_input, restart_environment, put_chunks. It has no `size_control`.
- Tests never touch the user's live core, terminals, kanban or transcripts.
  hc tests start their own core with `HC_SESSION`, `XDG_STATE_HOME` and
  `XDG_CONFIG_HOME` set to a short temp folder under `/tmp`, and stop it.

## Folders and owners
```
extras/bridge/
  package.json, .gitignore          lead
  bridge.mjs                        server   entry: serve | pair | devices | revoke <id>
  src/server/*.mjs                  server   http, ws, rpc table, auth, pairing, tailscale, kanban, usage, alerts, push
  src/hc/*.mjs                      hc       protocol client, state, terminals, actions
  src/chat/follow.mjs, claude.mjs   claude
  src/chat/codex.mjs, opencode.mjs  others
  src/chat/index.mjs                claude   picks a reader for a terminal
  test/<owner>-*.test.mjs           each owner
extras/mobile/
  src/core/**                       core     data layer, no React and no React Native
  everything else                   app
```

## Process
- `node bridge.mjs serve` listens on `127.0.0.1:4318` (`MC_BRIDGE_PORT`).
- State folder `~/.local/state/mission-control/bridge` (`MC_BRIDGE_STATE`),
  mode 0700, files 0600: `environment.json` {id, name}, `devices.json` (with
  each phone's push token),
  `pairing.json`. The id is a random UUID made once. The name is the host name
  until changed.
- `serve --tailscale` also runs `tailscale serve --bg --https=4318
  http://127.0.0.1:4318`, after checking the HTTPS capability and that the port
  isn't already serving something else. Without the flag it never touches
  Tailscale.
- Logs: time, method name, result. Never message text, tokens or transcripts.

## Who may connect
Every request except `GET /health` needs both:
1. `Tailscale-User-Login` equal to the login that owns this machine (read once
   from `tailscale status --json`). Skipped only with `MC_BRIDGE_DEV=1`, which
   the server refuses together with `--tailscale`.
2. `Authorization: Bearer <token>`. `POST /pair` takes a pairing code instead.

Also: `Host` must be localhost, 127.0.0.1 or this machine's MagicDNS name, with the right
port. An `Origin`, when present, must be that same host (React Native sends
one). Tokens are 32 random bytes, stored as SHA-256, compared in constant time.

Pairing: `bridge.mjs pair` writes the hash of a one-time code (10 minutes, five
tries) to `pairing.json` and prints a QR code and link:
`missioncontrol://pair?url=<https url>&code=<code>&name=<name>`.
`POST /pair {code, device}` returns `{token, environment}` and uses up the code.

The desktop's "Pair a phone" view runs these on the machine being paired. There is
no network route that makes a code.
- `bridge.mjs pair --json`: makes a new random code, which cancels the last one, and
  prints `{url, link, code, name, expiresAt, qr}`. `qr` is a list of rows of `0` and
  `1`, without the white border.
- `bridge.mjs pair --cancel`: the code stops working. The view runs it when it closes.
- `bridge.mjs devices --json`: `{devices: [{id, name, createdAt}], pairing}`.
  `pairing` is null once the code was used, cancelled or never made, else
  `{expiresAt, locked}`.
- `bridge.mjs revoke <id>`: removes a phone and ends its connections.
The code is only ever in the command's output, never in its arguments or a log.

`GET /health` returns `{name: "mc-bridge", version}` and nothing else.

## Alerts and pushes
`GET /alerts` needs both locks, like `/ws`. It answers
`{environment: {id, name}, alerts: [Alert]}` with everything that is open on this
machine now, oldest first.

```
Alert = {id, kind, terminal, callout, name, title, since}
  kind      needs_you | finished | decision | note
  terminal  the address, for needs_you and finished; else null
  callout   the callout id, for decision and note; else null
  name      the terminal's name; for a callout, its agent's name while that agent
            runs, else the agent's address
  title     the callout's title; null for terminals
  since     ms since the epoch when this state began
```
- `needs_you`: a terminal whose status is `blocked` or `error`, helpers included.
- `finished`: a lead terminal (no live parent) whose status is `done`. Helpers
  that finish give nothing.
- `decision`: a pending decision callout on this machine's kanban server.
  `note`: an unread note callout. With no kanban server there are no callout
  alerts.
- A terminal's alert appears only once its status has lasted 10 s, so a prompt
  answered at the desk never reaches the phone.
- `id` is stable while the alert is open and new when it opens again:
  `t:<address>:<startedAt>:<kind>:<since>` for terminals, `c:<callout id>` for
  callouts. The phone treats it as opaque.
- The agent's message or question is never in an alert.

**Pushes.** A paired phone gives its Firebase token with `push.register`. The
bridge keeps it on that phone's entry in `devices.json`. Revoking the phone drops
it. When the set of alert ids changes, the bridge sends every registered phone one
FCM message with data `{environment: <id>}` and nothing else: high priority when an
id was added, normal when ids were only removed. It never sends more than one
message per phone a second; changes in between go in the next one. A token FCM
reports as unregistered or invalid is dropped.

The bridge sends through the FCM HTTP v1 API with a service-account key read from
`MC_FIREBASE_KEY`, else `$XDG_CONFIG_HOME/mission-control/firebase-service-account.json`
(`~/.config` when `XDG_CONFIG_HOME` is unset or not absolute). It uses the key only
when the file's mode allows no access to group or others; otherwise it logs one line
and sends nothing. Without a key it still answers `/alerts` and `push.register`, and
leaves `push` out of `hello`. Tokens and keys are never logged.

Hello lists `alerts` in `features`, and `push` when a key is loaded. A phone shows
that a machine without `alerts` needs an update for notifications, and that one
without `push` can't send them.

A tap on a notification opens
`missioncontrol://agent?environment=<id>&terminal=<address>` or
`missioncontrol://callouts?environment=<id>&callout=<id>`. Links only navigate.

## Socket
`GET /ws` upgrades. Text frames are JSON. Requests `{id, method, params}`, answers
`{id, result}` or `{id, error: {code, message}}`, events `{event, data}`. Codes:
`invalid`, `not_found`, `conflict`, `blocked`, `unavailable`, `unsupported`,
`internal`. Unknown methods answer `unsupported`. The server sends
`{event: "ping"}` after 20 s without sending anything.

Binary frames carry terminal output to the phone: `[stream u32 LE][bytes]`.
A stream's first bytes always follow the `terminal.open` answer. Output is never
dropped: when the phone is slow, the bridge calls `hc.terminal.pause(stream)`,
which holds back credit so the core stops sending, and `resume(stream)` later.

The server also sends a WebSocket ping every 10 s and ends a connection that has
not answered for 25 s. Ending a connection closes its streams, which gives the
desktop its size back. Revoking a device ends its open connections.

### Methods
| Method | Params | Result |
|---|---|---|
| `hello` | `{app}` | `{environment, features}` |
| `push.register` | `{token}` (1 to 4096 characters) | `{}`; replaces this phone's token, an empty string removes it |
| `state.subscribe` | | `State`, then `state` events with a whole new `State`, at most every 150 ms |
| `chat.open` | `{terminal, limit?}` (60) | `{chat, items, more, source}`, then `chat` events `{chat, items}` to add or replace by id |
| `chat.older` | `{chat, before, limit?}` | `{items, more}` |
| `chat.item` | `{chat, id}` | the item with full text and detail |
| `chat.close` | `{chat}` | `{}` |
| `agent.send` | `{terminal, text, files?: [path], clientId}` | `{status, started}`; a repeated `clientId` is not sent twice |
| `agent.keys` | `{terminal, keys}` | `{}` |
| `agent.menu` | `{terminal}` | `{menu}`: what a blocked agent is asking, or null when it isn't blocked or the screen can't be read for certain |
| `agent.choose` | `{terminal, menu: id, picks: [key], text?}` | `{chosen, menu}`: the next menu, or null. `chosen` is false and nothing was submitted when the screen shows another menu now |
| `agent.interrupt` | `{terminal}` | `{outcome}` |
| `agent.upload` | `{terminal, name, data}` (base64, 8 MB) | `{path}` |
| `agent.close` | `{terminal}` | `{}`; ends it and every helper under it |
| `agent.start` | `{space?, folder?, command: [..] or template, model?, message?, name?}` | `{terminal, message}`; `message` is null when none was given, else `{sent, reason}` |
| `terminal.open` | `{terminal, cols, rows, mode: "watch" or "control", history?}` | `{stream, cols, rows}` |
| `terminal.input` | `{stream, data}` (base64) | `{}` |
| `terminal.resize` | `{stream, cols, rows}` | `{}` |
| `terminal.close` | `{stream}` | `{}` |
| `space.rename`, `tab.rename` | `{id, name}` | `{}` |
| `space.create` | `{name?, folder?}` | `{space, tab, terminal, named}` |
| `folders.search` | `{query}` | `{folders: [{path, name, git}]}` |
| `kanban.request` | `{method, path, body?}` | `{status, body}` |
| `usage.get` | | the file `~/.local/state/herdr/usage.json`, or null |
| `file.read` | `{terminal, path}` | `{path, name, text, size, truncated}` |
| `web.open` | `{port, path?}` | `{url}` |

`kanban.request` forwards only the kanban server's board routes, its checklist item routes
(`POST /cards/:id/items`, `PATCH /items/:id`, `DELETE /items/:id`), its callout routes
(`GET /callouts`, `PATCH /callouts/:id`, `POST /callouts/read`) and its feature routes
(`POST /projects/:id/features`, `PATCH /features/:id`, `DELETE /features/:id`); anything
else is refused.

More events: `terminal.size {stream, cols, rows}`, `terminal.closed {stream,
reason}`, `kanban {rev}`, `usage {}`.

`usage.get` answers at once with the saved file. When that reading is more than
a minute old, the bridge also runs `extras/herdr-usage/collect.mjs` in the
background, one run at a time. The collector rewrites the file, and the bridge
then sends `usage {}`, so the phone asks again and gets the new reading. A
failed run waits the same minute before the next try.

`watch` attaches with `observe: true` and never resizes the desktop. `control`
attaches at the phone's size. Closing a control stream gives the size back.

### State
```
State = {
  at, environment: {id, name, platform, version},
  spaces: [{id, name, folder, color, tabs: [{id, name, terminals: [address]}]}],
  terminals: [{
    address, parent, space, tab, name, title, cwd, startedAt,
    program, template,          // "claude", "codex", "opencode", "fish", ...
    status,                     // working | blocked | done | idle | error | null
    statusKind, message, progress, since,
    cols, rows, chat            // "claude" | "codex" | "opencode" | null
  }],
  starters: [{id, name, template, command, models?, pick?}],
  kanban: {available}
}
```
`program` is the base name of the first word of the foreground command, then the
foreground name, then the terminal's own command. The order matters: agents are
started through a shell, and Claude Code's process is named after its version.

Only this machine's live terminals. `terminals` covers helpers and plain shells.
Times are epoch ms.

`title` starts at its first letter or digit. Agents put an animated spinner in
front of their title while they work, and the bridge drops it, because each new
frame would otherwise send the whole state to every phone about ten times a
second. Chat matching inside the bridge still reads the full title.

`starters` offers the same choices as New on the desktop: the installed agents.
Templates are no longer listed, because the desktop dropped them, but `template`
stays on each entry as null, and `agent.start` still accepts a template name.
`agent.start` sends the message as written and adds nothing to it. An unnamed
tab's `name` is its number, and the agent's `title` says what it is doing.

`models` lists the models New offers for that agent, in the order shown:
`[{family, name, model}]`, such as `{family: "opus", name: "Opus", model:
"opus"}`. `model` is the id the agent's tool takes, the newest of that family
found on this machine. `pick` is the family chosen first. Both are left out for
an agent with no model choice, and `models` can arrive in a later state than the
agent while the bridge asks the tools. The table and the lookups live in
`extras/herdr-app/mods/hd-new/models.js`, shared with the desktop.

`agent.start` with `model` starts the agent on that model the way the desktop
does: `--model <id>` for Claude Code and Antigravity, `-m <id>` for Codex, and
for OpenCode `OPENCODE_CONFIG_CONTENT` with `--standalone`. It applies only to
an argv `command`, and only when `model` is one of that agent's `models`;
anything else is `invalid`.

The process id stays on the machine. Inside the bridge, `hc.terminalInfo(address)`
gives `{terminal, pid, cwd, chat, title, startedAt}` for the chat readers, or null.

Spaces and tabs come from the core document `herdr-app`, colours from
`~/.config/herdr-app/shared.json` (`space.colors`), read only. A terminal
started for a space carries the labels `herdr.space` and `herdr.tab` with
`keep: true`. An unknown space id makes Herdr create the space.

`space.create` makes a space with one tab that runs a plain shell, because a
Herdr space always has at least one tab. The shell is `$SHELL -l`, or
`/bin/sh -l` when `SHELL` is unset, started in `folder` (home when it is left
out) with new space and tab ids and `keep: true`. `folder` must be an absolute
path to a folder on that machine, else the call is `invalid`. Herdr gives the
new space its own name and stored folder when the desktop app takes the
terminal in, so the bridge waits up to about 5 seconds for the space to appear
in the `herdr-app` document and then writes the given `name` and `folder` into
it. `named` is true once they are written, or when neither was given. It is
false when Herdr had not taken the space in by then, which happens when the
desktop app is closed on that machine. The space then shows up later with
Herdr's own name, taken from the folder. Hello lists `space.create` in
`features`, and a phone hides or disables New space when it is missing.

### Chat items
```
Item = {
  id, at, kind,
  text, clipped,                // clipped: the full text is in chat.item
  tool:     {name, title, status, added?, removed?, detail?},   // running | ok | error
             // added, removed: line counts for an edit or a new file
  question: {questions: [{id, header, text, multi, options: [{label, description}]}], answers, reply?},
             // reply: "message" when the next message answers it (Codex async questions)
  from,                         // sender, for messages another agent typed
  images                        // count
}
kind = user | assistant | thinking | tool | question | agent | notice
```
- Ids are stable: reading the file again gives the same ids in the same order.
- A tool call and its result are one item. It changes when the result arrives.
- List items clip `text` at 4,000 characters, thinking at 240. `detail` is left
  out of lists: `{input, output, diff}`, each at most 64 KB.
- `title` is one readable line: "Edited store.mjs", "Ran npm test".
- `agent` is a message that starts with an `<hc from="...">` tag.
- `notice` covers compaction, interruptions and errors.
- A question with `reply: "message"` is answered with `agent.send`: the option's
  label, or each question followed by its label on the next line. Without `reply`
  it waits in the terminal.
- Codex wraps its work in `exec` calls. Each command, edit, search and MCP call
  inside one is an item of its own.
- Helpers run by the agent itself (sidechains) are left out. Their tool call stays.

### Menu
The question, permission prompt or last check an agent is waiting on, read from
its screen by `hc/menu.mjs`. It works the same for Claude, Codex, OpenCode and
Antigravity, with or without a chat.
```
{id, kind: question | approval | review, text, detail, multi, more,
 options: [{key, label, description, checked}], typed, next}
```
- `id` changes with anything on the menu, ticks included, so an answer to an old
  menu is refused.
- `picks` holds one key, or every key that should be ticked when `multi`.
- `typed` is set when `text` may be sent instead of a pick.
- `more` means other pages follow, ending in a `review`.
- `detail` is the command or the reason in a permission prompt.
- The phone falls back to the key buttons when `menu` is null or the bridge is too
  old to know the method. The desktop answers in the terminal itself.

### Files
`file.read` lets the phone open a file an agent links to. `path` is absolute or
relative to the terminal's folder; the phone strips a line suffix (`:12`,
`:12:3`, `#L12`) first and keeps it to scroll to. The bridge resolves symlinks
and answers only for files inside the terminal's folder or the git repository
that holds it: anything else is `not_found`, so the phone can't probe the disk.
Text only, read as UTF-8: a file with NUL bytes in its first 8 KB is
`unsupported`. `text` holds at most the first 512 KB, with `truncated` set when
there was more. `size` is the whole file in bytes. Hello lists `file` in
`features`.

### Web pages
`web.open` opens a page served on the machine's own loopback (`localhost`,
`127.0.0.1`, `[::1]`, `0.0.0.0`), such as a dev server. `port` is 1–65535 and
not the bridge's own ports; `path` starts with `/` (default `/`, query kept).

The bridge listens a second time on `127.0.0.1:4319`, and `tailscale serve`
puts HTTPS on port 4319 of the machine's tailnet name, the same way as 4318.
A page needs a whole origin to itself, because dev servers load from the root
(`/assets/...`); under a path on 4318 those requests would reach the bridge.

`url` is `https://<machine>:4319/__mc/open?ticket=<ticket>`. The ticket is
random, works once and lapses after 60 s. Opening it sets the cookie `mc_web`
(random, HttpOnly, Secure, SameSite=Lax, 12 hours) tied to that port, then
redirects to `path`. Every other request on 4319 needs a live `mc_web`
cookie, else 401. Requests and WebSocket upgrades go to `127.0.0.1:<port>`
with `Host: localhost:<port>`; nothing is rewritten. A new ticket moves the
cookie to its port. Revoking a device ends its cookies. Hello lists `web` in
`features` once 4319 is listening.

Port 4319 is put on the tailnet the same way as 4318: the login service runs
`node bridge.mjs serve --tailscale`, which sets up both ports on every start
and only logs a failure. When
`tailscale serve status` shows nothing on 4319, `web.open` answers
`unavailable` with that command in its message, so the phone can show it.

The desktop renders no chats (agents are terminals there, and a terminal
opens links itself), so files and web pages are phone only.

### Reader interface
```
matchX({terminal, pid, cwd, title, startedAt}) -> Promise<source | null>     // finds the session
openX(source, {onItems}) -> Promise<{latest(limit), older(id, limit), item(id), close()}>
```
`follow.mjs` exports `followJsonl(path, {onRecords, onReset, from})`. It keeps a byte
offset, reads complete lines only, starts again when the file is replaced or
gets shorter, survives a bad line, and never holds the whole file in memory.
Files reach 35 MB. Opening a chat reads from the end and answers in under 300 ms.

## App data layer (`src/core`)
Plain TypeScript with the socket, storage and clock passed in. It runs under
`node --test` with Node's type stripping, so no enums, namespaces or JSX.
- `environments`: add, rename, remove, list; token kept apart from the rest.
- `connection`: one per machine. States: connecting, online, offline,
  unauthorised. On return to the foreground it probes the socket, opens a second
  after 150 ms without an answer, and keeps whichever answers first. Backoff from
  250 ms to 30 s with jitter. A dead machine never delays another.
- `callouts`: one record per machine, loaded and changed through
  `kanban.request` (`GET /callouts`, `PATCH /callouts/:id`). It reloads when a
  machine's kanban `rev` changes and every 30 s. How the phone uses it is in
  [docs/phone-app.md](../phone-app.md#how-callouts-reach-the-phone).
- `alerts`: per machine, the alert ids already shown. Given a machine's `/alerts`
  answer it says which notifications to post and which to clear. A known id
  posts nothing, even if it was swiped away. The first answer after pairing
  posts nothing. A 401 or removing the machine clears its notifications.
- `inbox`: merges every machine. Sections Needs you, Finished, Working, Idle, as
  in `extras/herdr-app/mods/hd-inbox/main.js`, with helpers under their lead. A
  terminal is identified by environment id plus address. Keeps the last known
  state of an offline machine, marked as such.
- `outbox`: unsent messages survive a restart, go out in order per agent, once.
- `chats`: opens, pages, merges items by id, reopens after a reconnect.

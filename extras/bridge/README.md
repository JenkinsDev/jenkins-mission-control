# mc-bridge

The bridge for the Mission Control phone app. It is a Node 24 server that
talks to the local Herdr core, reads agent transcripts, passes on kanban and
usage, and serves them over a WebSocket to paired phones. The protocol is in
[docs/contracts/mobile.md](../../docs/contracts/mobile.md)
and the install guide is [docs/setup/mobile.md](../../docs/setup/mobile.md).

## Commands

Run from `extras/bridge/` (or use the full path to `bridge.mjs`):

```sh
node bridge.mjs serve             # listen on 127.0.0.1:4318
node bridge.mjs pair              # print a pairing QR code and link
node bridge.mjs devices           # list paired phones
node bridge.mjs revoke <device>   # remove a paired phone
node bridge.mjs serve --tailscale # also run `tailscale serve` after checks
```

`serve --tailscale` refuses to run with `MC_BRIDGE_DEV=1`. `pair` needs
Tailscale's MagicDNS name unless `MC_BRIDGE_DEV=1`. A pairing code lasts ten
minutes and allows five tries; pairing stores only the token's hash and uses
the code up. Revoking a device removes its token and ends its open
connections.

## Service

`service/install.sh` installs the bridge as a login service for the current
user and restarts it with the new code. It uses a LaunchAgent on macOS
(`~/Library/LaunchAgents/com.jenkins.mission-control.bridge.plist`, logs in
`~/Library/Logs/mission-control/bridge.log` and `bridge.err.log`) and a
systemd user unit on Linux
(`~/.config/systemd/user/mc-bridge.service`, logs in the user journal). The
service runs `node bridge.mjs serve` without `--tailscale`; serving over
Tailscale is a separate step the user runs. `./install.sh` at the repo root
runs `npm ci` here and then this script. The templates are
`service/launchd.plist.in` and `service/systemd.service.in`.

## Environment

- `MC_BRIDGE_PORT`: port to listen on. Defaults to `4318`.
- `MC_BRIDGE_STATE`: state folder. Defaults to
  `~/.local/state/mission-control/bridge`. It holds `environment.json`
  (`{id, name}`), `devices.json` (with each phone's push token) and `pairing.json`, mode 0700 with files
  0600.
- `MC_KANBAN_PORT`: local kanban server port. Defaults to `4317`.
- `MC_FIREBASE_KEY`: the Firebase service-account key for phone pushes.
  Defaults to `$XDG_CONFIG_HOME/mission-control/firebase-service-account.json`,
  or `~/.config/...` when `XDG_CONFIG_HOME` is unset. Used only at mode 0600,
  read once at start. Without it the bridge sends no pushes.
- `MC_BRIDGE_DEV`: `1` skips the Tailscale login check and uses localhost for
  pairing. For local testing only; never use it with the service.

## Notifications

`src/server/alerts.mjs` works out what is open on this machine: agents that
need you, finished lead agents, and pending callouts from the local kanban
server. It serves them on `GET /alerts`. When the set changes it asks
`src/server/push.mjs` to send each paired phone an empty Firebase push, which
makes the phone fetch `/alerts`. `push.mjs` talks to the FCM HTTP v1 API with
`node:crypto` and `fetch`, and no Google library. A phone gives its push token
with `push.register`; it is kept on the phone's entry in `devices.json`.

## Tests

```sh
cd extras/bridge && node --test
```

The tests use temporary state folders and their own ports. They never touch
the live Herdr core, kanban server, transcripts or paired devices.

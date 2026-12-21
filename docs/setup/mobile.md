# Mission Control on the phone

## What it is

Mission Control has an Android app with four pages: Agents, Callouts,
Environments and Kanban, and a plus sheet for starting agents, spaces, cards
and machines. The pages are described in [docs/phone-app.md](../phone-app.md).
The phone talks to every machine itself over Tailscale, and merges what the
machines report.

Each machine runs a small Node server, the **bridge** (`extras/bridge/`). It
listens on `127.0.0.1:4318`, talks to that machine's Herdr core, reads agent
transcripts, passes on kanban requests to the local kanban server and serves
the usage file. When the phone asks for usage and the file is more than a
minute old, the bridge runs `extras/herdr-usage/collect.mjs` to refresh it.
`tailscale serve` puts HTTPS on port 4318 for the tailnet.
The phone connects to each bridge with that machine's URL and token. A
bridge only lists its own machine's terminals. The phone gets the kanban board
from the bridge on the machine that runs the kanban server.

The interface between bridge, readers and app is in
[docs/contracts/mobile.md](../../docs/contracts/mobile.md).
What exists today is tracked in
[features/mobile/TODO.md](../../features/mobile/TODO.md).

## Features on the Kanban page

A card in a feature shows a layers icon and how many features it's in, on
the line under its title. Tapping the count lists those features, and picking
one shows only that feature's cards. The layers button in the header opens the
Features sheet. Its badge counts the features that need a look. The sheet
groups features into Needs a look (Nothing left, then Stale), Active and No
cards yet, and each one shows its state and last activity. The sheet also has
New feature, a page per feature with Archive, and Archived features with
Restore. While a feature is picked, "Showing the cards of" and its title sit
under the header, with Show all to go back. The card overlay lists the card's
features, and Change features ticks them on or off.

The button and the card counts are hidden when the machine's kanban server
predates features. When the machine is offline, the list still shows the last
board, and changes are turned off. The rules and states come from the kanban
server ([docs/contracts/kanban.md](../contracts/kanban.md)); the phone's
ordering and wording are in `extras/mobile/src/screens/kanban/features.ts`.

## Checklists, tags and history on a card

A card with a [checklist](kanban.md#checklists-tags-and-history) shows its
count, such as 2/3, and a pill for each of its tags, Needs verification and
Decision, on a line of their own under the title. Search finds cards by
those tag names.

On the open card, a bar under the title shows how much of the checklist is
closed. Tapping it opens the Checklist sheet: a tick box toggles an item
between open and done, the menu on a row has Skip, Reopen and Remove, and
the row at the bottom adds a To-do, a Check or Your check. A card with no
items shows a Checklist row that opens the same sheet. A History row at the
foot of the card opens a sheet that lists what happened to the card, oldest
first. Each sheet links to the other.

The bar, the rows and the sheets are hidden when the machine's kanban
server is older than schema 7. When the machine is offline the checklist
still shows and changes are turned off. The card opened from the board
(`CardOverlay.tsx`) and the card opened from a link (`CardScreen.tsx`) share
the wiring in `CardExtras.tsx`, and the wording is in `items.ts`, both in
`extras/mobile/src/screens/kanban/`.

## Install the bridge

On every machine you want the phone to reach:

- Node 24, npm and the repo clone.
- Tailscale installed, running and logged in. The phone and the machine must
  be on the same tailnet and logged in as the same user. HTTPS certificates
  must be enabled for the tailnet in the Tailscale admin console.
- Herdr running for terminals and agents to appear. Kanban works when that
  machine's kanban server is running.

Run `./install.sh` in the repo. For the bridge it runs `npm ci` in
`extras/bridge/` and then `extras/bridge/service/install.sh`, which installs
a login service for the current user and starts it. Run `./install.sh` again
after a pull, moving the clone, or changing the Node version. It is safe to
run more than once.

- **macOS:** a LaunchAgent at
  `~/Library/LaunchAgents/com.jenkins.mission-control.bridge.plist`. It
  starts at login and restarts when the bridge exits with an error. Logs are
  in `~/Library/Logs/mission-control/bridge.log` and `bridge.err.log`.
- **Linux:** a systemd user unit at
  `~/.config/systemd/user/mc-bridge.service`, enabled for
  `default.target`. It starts at login and restarts on failure. Logs go to
  the user journal. To keep it running while you are logged out, run
  `loginctl enable-linger "$USER"` once.

The service runs `node bridge.mjs serve --tailscale` with the PATH that ran
`install.sh`, so every start puts the bridge on the tailnet (see below).

Check that the bridge is up:

```sh
curl http://127.0.0.1:4318/health
```

It answers `{"name":"mc-bridge","version":"0.1.0"}` (the version is the one
in `extras/bridge/package.json`).

Restart it after changing code or settings:

```sh
# macOS
launchctl kickstart -k gui/$(id -u)/com.jenkins.mission-control.bridge

# Linux
systemctl --user restart mc-bridge.service
```

On Linux, `systemctl --user status mc-bridge.service` and
`journalctl --user -u mc-bridge.service` show its state and log.

## Serve over Tailscale

The bridge service does this itself each time it starts, on macOS and Linux.
It runs `tailscale serve` for both of its ports, the same as:

```sh
tailscale serve --bg --https=4318 http://127.0.0.1:4318
tailscale serve --bg --https=4319 http://127.0.0.1:4319
```

It first checks that HTTPS certificates are enabled on the tailnet and that
the ports aren't already serving something else. A port that is already set up
is left as it is. If a port can't be served, the bridge logs why in
`bridge.err.log` (macOS) or the user journal (Linux) and keeps running on this
machine; the phone can't reach it until that's fixed.

Two things it can't do for you:

- HTTPS certificates must be enabled in the Tailscale admin console.
- On Linux, `tailscale serve` needs your user to be Tailscale's operator. Run
  `sudo tailscale set --operator=$USER` once, then restart the bridge.

Check it with `tailscale serve status`. The bridge is then at
`https://<machine>.<tailnet>.ts.net:4318`. Port 4319 carries local web pages
(a dev server on `localhost`) that the phone opens from a chat link. It only
answers a paired phone: the phone asks the bridge for a one-time link, which
sets a cookie for that page. Serve keeps both, never Funnel: Funnel would
publish the bridge to the public internet.

## Build and install the app

The app is in `extras/mobile/` and is for Android, arm64. It needs Node and
the Android SDK with Java and Gradle through the Expo project. From the repo:

```sh
cd extras/mobile
npm install
npx expo prebuild --platform android
cd android
./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a
```

The APK is
`extras/mobile/android/app/build/outputs/apk/release/app-release.apk`. It
bundles the JavaScript and runs without Metro. It is signed with the debug
key and contains only `arm64-v8a`.

Install it on the phone with USB debugging or wireless debugging on:

```sh
adb install -r extras/mobile/android/app/build/outputs/apk/release/app-release.apk
```

`android/` is generated by `expo prebuild` and ignored by git.

## Notifications

When an agent on any machine needs you, a lead agent finishes, or a callout
arrives, the phone posts a notification within seconds, also with the screen
off. Each machine's bridge sends a Firebase push that carries only the
machine's id. The push wakes the app, which asks that machine over Tailscale
what is open. Google sees that a push happened and when, never what it is
about. The details are in
[docs/contracts/mobile.md](../contracts/mobile.md#alerts-and-pushes).

### Build the app with Firebase

1. In a Firebase project, add an Android app with the package name
   `us.jenkinsdev.missioncontrol`. A fork uses its own package name and sets
   `MC_ANDROID_PACKAGE` to it when it builds.
2. Download that app's `google-services.json` to
   `~/.config/mission-control/mobile/google-services.json`. When
   `XDG_CONFIG_HOME` is set, the folder is
   `$XDG_CONFIG_HOME/mission-control/mobile/` instead. `MC_GOOGLE_SERVICES`
   can point at the file anywhere else. Keep it out of the repo.
3. Run `npx expo prebuild --platform android` and build as above. Run the
   prebuild again whenever you add, move or change the file.

A build without the file works and has no notifications.

### Give each machine the Firebase key

Each machine's bridge needs the project's service-account key to send pushes.
In the Firebase console, open Project settings, Service accounts, and generate
a new private key. Copy the file to every machine that runs a bridge:

```sh
mkdir -p ~/.config/mission-control
mv ~/Downloads/<project>-firebase-adminsdk-*.json ~/.config/mission-control/firebase-service-account.json
chmod 600 ~/.config/mission-control/firebase-service-account.json
```

When `XDG_CONFIG_HOME` is set to an absolute path, the bridge looks in
`$XDG_CONFIG_HOME/mission-control/` instead. `MC_FIREBASE_KEY` can point at
the file anywhere else. The bridge uses the key only when the file's mode
gives no access to group or others. Otherwise it logs one line saying the
permissions are too open and sends nothing. It reads the key when it starts,
so restart the bridge after adding or changing it (see above). Keep the key
out of the repo: anyone with it can send pushes to your phones, though a push
only makes the phone ask your machines what is open.

### On the phone

Open Machines with the laptop button at the top of the Agents page. The
Notifications row shows whether Mission Control may post notifications. The
app asks once, the first time it opens. If you said no, tap the row to allow
them, or to open Android settings when they were turned off
there. Under it, each machine says whether it can send notifications:

- **Can send notifications**: all is set up.
- **Can't send notifications. It has no Firebase key.**: the bridge on that
  machine has no service-account key, or the key's mode isn't 0600.
- **Update its bridge to get notifications**: that machine runs an older
  bridge. Pull and run `./install.sh` there.
- **Known once it connects**: the phone hasn't reached that machine since the
  app started.

Agents that need you and decisions use the "Needs you" channel, which makes
a sound. Finished agents and notes use "Updates", which doesn't. You can
change either one in Android's notification settings for Mission Control.
When Android is set to hide sensitive content on the lock screen, the lock
screen shows only that Mission Control has a notification, and agent names
and callout titles appear after unlocking. A tap opens the agent, or the
callout on the Callouts page. The agent open on screen gets no
notification, and opening an agent clears its notification.

A pushed alert the phone missed shows with the next push or the next time
the app opens.

### When no notifications arrive

Check these in order:

1. **Permission:** Machines should say "Allowed on this phone".
2. **The machine:** its line in Machines should say "Can send
   notifications". If not, follow what it says above.
3. **The build:** the app must be built with `google-services.json`, with the
   package name registered in the same Firebase project as the machine's
   key. Building without the file, or with a file from another project, gives
   no notifications and no error on the phone.
4. **Open the app once** after installing or pairing. The app gives each
   machine its push token while it is open and connected. The first check
   after pairing records what is already open without notifying.
5. **The bridge log** on the machine says when it can't read the Firebase key
   or when sending to Firebase fails. It never shows tokens.
6. **Battery:** if notifications arrive only when you open the app, or late,
   set Mission Control's battery usage to Unrestricted in Android settings
   under Apps, Mission Control, Battery.

## Pair a phone

Pairing works only while the bridge is running and Tailscale Serve is set up
for this machine.

1. On that machine, open the Herdr desktop app and click **Phone** in the title
   bar. It shows a QR code, the same code in letters, and the machine's address.
2. On the phone, tap **Scan a code** on the first screen, or under Machines when
   it already has one. You can type the address and code instead.

The code is random and made new each time the window opens. It works once, lasts
ten minutes and allows five tries. A new code replaces the last one, and closing
the window cancels it. Only the code's hash is written, to `pairing.json` in the
bridge state folder. The phone keeps its token in Android's secure storage.

On a machine without the desktop app, print the QR code and link in a terminal:

```sh
node ~/.local/share/jenkins-mission-control/extras/bridge/bridge.mjs pair
```

The link is
`missioncontrol://pair?url=https%3A%2F%2F<magic-dns>%3A4318&code=<code>&name=<machine name>`.
It carries the address and code, never the token.

The bridge state folder is `~/.local/state/mission-control/bridge`, mode
0700 with files 0600. It holds `environment.json` (`{id, name}`),
`devices.json` and `pairing.json`.

## List and revoke phones

The desktop's Phone window lists paired phones and can remove them. In a
terminal, list them with the id, name and pairing time:

```sh
node ~/.local/share/jenkins-mission-control/extras/bridge/bridge.mjs devices
```

It prints one line per device, or `No paired devices.`

Revoke one by its id:

```sh
node ~/.local/share/jenkins-mission-control/extras/bridge/bridge.mjs revoke <device id>
```

This removes the device's token from `devices.json` and ends its open
connections. You don't need to restart the bridge. The phone must be paired
again to connect.

## What can reach the bridge

The bridge listens on `127.0.0.1:4318` only. Locally, other programs can
reach it on that address. From the tailnet, only traffic through
`tailscale serve --https=4318` reaches it, with HTTPS.

Every route except `GET /health` needs both of these:

1. A Tailscale user header (`Tailscale-User-Login`) equal to the login that
   owns this machine, read from `tailscale status --json` when the bridge
   starts. Traffic that doesn't come through Tailscale Serve has no header
   and is refused. Other Tailscale users are refused too.
2. `Authorization: Bearer <token>` from a paired device. `POST /pair` takes
   a pairing code in place of the token, and uses the code up.

`GET /health` answers `{name, version}` and reveals nothing else. A request's
`Host` must be `localhost`, `127.0.0.1` or this machine's MagicDNS name with
port 4318,
and an `Origin`, when present, must match that host. Those checks keep other
host names and browser pages from reaching the bridge.

Tokens are 32 random bytes, stored as SHA-256 hashes, and compared in
constant time. Anyone with both the Tailscale login and a paired token can
control terminals on that machine, so treat the phone and its token like a
shell login.

`MC_BRIDGE_DEV=1` turns off the Tailscale login check and uses localhost for
pairing. Use it only for local testing; keep it out of the service, and the
bridge refuses it together with `--tailscale`.

The kanban server itself listens only on `127.0.0.1:4317`. The phone reaches it
through the bridge on that machine.

## When it doesn't connect

Check these in order:

1. **Local health:** `curl http://127.0.0.1:4318/health` on the machine.
   - No answer: the bridge is stopped or crashed. Check the service status
     (`launchctl print gui/$(id -u)/com.jenkins.mission-control.bridge` on
     macOS, `systemctl --user status mc-bridge.service` on Linux) and the logs
     above.
   - `Port 4318 is already in use.`: another program has the port, or an old
     hand-started bridge is still running. Stop it and restart the service.
   - `Could not run the tailscale command.`, `Could not find the Tailscale
     login...` or `Tailscale has no MagicDNS name...`: Tailscale isn't
     installed, isn't running, isn't logged in, or has no MagicDNS name. Check
     `tailscale status`. The service restarts on failure, so fixing Tailscale
     is enough.
2. **Tailscale Serve:** `tailscale serve status` on the machine should show
   port 4318 forwarding to `http://127.0.0.1:4318`. If it doesn't, run the
   `tailscale serve --bg --https=4318 http://127.0.0.1:4318` step again. If
   HTTPS certificates are disabled, enable them in the Tailscale admin
   console.
3. **From the phone:** with Tailscale switched on for the phone, open
   `https://<machine>.<tailnet>.ts.net:4318/health` in the phone's browser.
   It should show the same JSON as the local check.
   - No connection or certificate warning: the phone's Tailscale is off, the
     machine is off or asleep, Serve isn't configured, or the URL isn't the
     machine's MagicDNS name.
   - `Host header is not allowed.`: the URL used a Tailscale IP or another
     host name, or the wrong port. Use the MagicDNS name and port 4318.
   - `Tailscale login is required.`: the request didn't come through Tailscale
     Serve as the same user. Check that the phone is logged in to the same
     tailnet and user as the machine.
4. **Pairing:** `Pairing code is wrong.`, `Pairing code has expired.` or
   `Pairing code has too many attempts.` means the code was typed wrong, the
   ten minutes passed, or five tries were used. Run `pair` again for a new
   code. The device name is required by the app.
   - If pairing succeeds but the app says unauthorised, the device was
     revoked or its token was replaced. Pair again or check `devices`.
5. **An agent or terminal is missing:** the bridge lists only this machine's
   live terminals from Herdr. Check that Herdr is running on that machine and
   that the terminal is still open there. A machine that is offline keeps its
   last known state on the phone, marked offline.
6. **Kanban is unavailable:** the board is served by the kanban server on the
   main Mac. Check `curl http://127.0.0.1:4317/health` there and read
   [kanban.md](kanban.md). The phone needs that
   machine to be online to change cards.

The bridge log shows time, HTTP method, path and status, and method names.
It never logs message text, tokens or transcripts.

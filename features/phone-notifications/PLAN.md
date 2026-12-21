# Phone notifications

## Now
Built and live on both bridges (8aea995, 2026-12-21), with the Firebase key on
both machines; Google accepts the key. Not yet tried on a phone. Next: David
builds the app with `google-services.json`, pairs again under the new package
and checks the wake test and the rest (MC-73, MC-75, note #223).

## Goal
When an agent on any machine needs David, or a lead agent finishes, the phone
should say so within seconds, even with the screen off. Today the phone shows
this only while the app is open, so a blocked agent can wait for hours.

## Approach
Each bridge sends an empty push through Firebase Cloud Messaging when its set
of open alerts changes. The push wakes the app, which asks that machine what
is open over Tailscale and posts or clears its own notifications. Google sees
only that a push happened and when.

### Contract (`docs/contracts/mobile.md`, changed first)
- Socket method `push.register {token}`. The phone calls it on every paired
  machine at start and when Firebase gives it a new token. The bridge keeps
  one push token per paired phone. Unpairing the phone removes it.
- `GET /alerts`, behind the same two locks as `/ws`. Answers
  `{environment: {id, name}, alerts: [{id, kind, terminal?, callout?, name, title?, since}]}`.
  `kind` is `needs_you`, `finished`, `decision` or `note`.
- `hello` adds `alerts` to `features` when the bridge has the route, and
  `push` when it also has a Firebase key. The phone uses them to say that a
  machine can't send notifications. An older bridge has neither and keeps
  working.

### Bridge
- `extras/bridge/src/server/alerts.mjs` decides what is an alert:
  - `blocked` and `error` are `needs_you`, with sound.
  - `done` on a lead agent is `finished`, without sound. Finished helpers and
    working agents give nothing.
  - Open decision callouts on this machine's kanban server are `decision`,
    with sound. Note callouts are `note`, without sound. The title is sent.
  - An alert opens after its state has lasted 10 seconds, so a prompt
    answered at the desk doesn't buzz the phone.
  - The id comes from the terminal, its start time, the status, the kind and
    `since`, or from the callout id, so a new question gets a new id.
- `extras/bridge/src/server/push.mjs` sends through the FCM HTTP v1 API. It
  signs the OAuth token with `node:crypto`, so there is no Google library. A
  new alert sends a high-priority push. A cleared alert sends a
  normal-priority one, because Android can stop letting an app wake the phone
  if its high-priority pushes often end in no notification.
- The service-account key is read from
  `$XDG_CONFIG_HOME/mission-control/firebase-service-account.json` (default
  `~/.config`), or `MC_FIREBASE_KEY`. The bridge reads it only if its mode is
  0600. Without a key the bridge sends nothing and leaves `push` out of
  `hello`. Push tokens live in the bridge's existing state folder.

### Phone
- Adds `expo-notifications` and `expo-task-manager`.
- A new `app.config.js` includes `google-services.json` from
  `$XDG_CONFIG_HOME/mission-control/mobile/google-services.json`, or
  `MC_GOOGLE_SERVICES`, only when the file exists. It never sits in the repo,
  and a build without it has no notifications. It also reads the Android
  package from `MC_ANDROID_PACKAGE`, default `us.jenkinsdev.missioncontrol`,
  so a fork registers its own package in its own Firebase project.
- A background task runs on each push: it reads that machine's token from
  `expo-secure-store`, asks `/alerts`, then posts new ids and clears ids that
  are gone. Opening the app checks every machine the same way.
- The phone stores, per machine, the ids it has shown. A known id posts
  nothing, even if it was swiped away. The first check after pairing records
  what is already open without a sound. A 401 or removing a machine clears
  its notifications.
- Two channels, with and without sound, both private: when Android hides
  sensitive content on the lock screen, names and callout titles appear only
  after unlocking. No notification has buttons.
- A tap opens `missioncontrol://agent?environment=<id>&terminal=<address>`,
  or the callouts for a callout. `src/app/navigation.tsx` needs the new case.
  No alert is posted for the agent open on screen, and opening an agent
  clears its notification on the phone.
- Machines shows the notification permission and, per machine, whether it
  can send notifications.

### Desktop
No change. Herdr already posts its own notifications on the desktop.

### Order
1. David creates the Firebase project and the key.
2. Spike on the S24 (riskiest): an empty high-priority push must run the
   background task with the screen off, with the app in the background and
   after swiping it away. If it doesn't, the fallback is a small Kotlin
   `FirebaseMessagingService` that asks `/alerts` itself.
3. Contract, then the bridge with tests, FCM faked.
4. The phone: registration, background task, notifications, tap.
5. Machines settings, then the docs.

## Decisions
- **Firebase, content-free** (#188, 2026-12-21). Rejected: our own
  foreground service holding a request to every machine
  ([notes/no-firebase-research.md](notes/no-firebase-research.md)). It needed
  a permanent drawer entry, the battery exemption, a Kotlin service, a safety
  net for silent request deaths, and it relied on Tailscale waking a sleeping
  phone, which was never tested.
- **Every machine sends its own pushes** and holds its own copy of the key.
  Rejected: one sender on the main Mac, which goes quiet when it sleeps.
- **Keys in XDG locations, outside the repo** (David, 2026-12-21). The
  bridge's own state folder ignores `XDG_STATE_HOME`; fixing that would move
  existing pairings, so it is left alone.
- **Package `us.jenkinsdev.missioncontrol`** (David, 2026-12-21), replacing
  `com.jenkins.missioncontrol`. Android treats it as a new app, so the phone
  pairs every machine again. Forks override it with `MC_ANDROID_PACKAGE`.
- **Sound** (#145): decisions, blocked and errored agents with sound;
  finished lead agents and notes without; finished helpers and working
  agents nothing.
- **Callout titles after unlocking, tap opens the app** (#144).
- **Private channels with no public version** (2026-12-21). expo-notifications
  can't set Android's public version, so the lock screen can't say which kind
  of alert it is without a native piece of our own. Left out until David
  misses it.
- **The app root loads lazily**, so a push that starts the app in the
  background runs the alert task without creating the core and opening
  sockets to every machine.
- **The app asks for notification permission once, on first launch** (#221).
  After that only the Machines row asks.
- **No buttons in notifications** (#146). A permission prompt opens the agent.
- **A missed push waits for the next push or the next time the app opens.**
  Nothing more is added.
- **A shared "seen" mark is deferred** (#184, #191). Reading on either screen
  should clear the alert, but nothing shared records that an agent was seen:
  the core keeps `done` until the agent works again, and Herdr's own seen
  state is per screen in `view.json`. The proposal is a core label
  `mc.seen=<since>` set by the phone through the bridge and by a desktop mod
  on focus. David will decide after using notifications for a while. Until
  then a finished alert clears when the agent works again, or when it is
  opened on the phone, on the phone only.

## Scope
In: Android, every paired machine, agents and callouts.
Out: iOS, answering from a notification, the shared seen mark, a token
limited to alerts.

## Docs
- `docs/contracts/mobile.md`: `push.register`, `/alerts`, the new features.
- `docs/setup/mobile.md`: Firebase setup, the package name, where the key
  files go, the environment variables, and what to check when no
  notifications arrive.
- `extras/mobile/README.md` and the bridge's README: `app.config.js`,
  `alerts.mjs` and `push.mjs`.
- `docs/INDEX.md`: any new page.
- `features/mobile/PLAN.md`: its notifications line points here.

Each card's notes list the docs it must update, and no card is finished
until they are true.

## Status
IN PROGRESS

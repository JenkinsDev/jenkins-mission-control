# Phone notifications without Firebase (rejected)

Rejected on 2026-12-21 in favour of content-free Firebase pushes, see
[../PLAN.md](../PLAN.md). Kept for the Android background limits, the
Tailscale reports and the alert rules, which the new plan reuses.

Research and design from 2026-12-16. Nothing here is built, and nothing was
tried on a phone. Numbers come from the linked pages unless marked as an
estimate.

## Recommendation
Build the user's idea first: a check every 15 minutes that asks each machine
what needs attention and posts local notifications. Then add a small foreground
service that keeps one quiet request open to each machine, and keep the
15-minute check as its safety net.

The check alone is too slow for an agent waiting on a permission. The service
should bring that down to seconds, at the price of a permanent entry in the
notification drawer and some battery. Both use the same bridge route and the
same Kotlin code, so the first step isn't thrown away.

## 1. How often a tick can run
- **WorkManager and JobScheduler** repeat every 15 minutes at best
  ([WorkManager][work]). In Doze they wait for a maintenance window
  ([Doze][doze]). Android doesn't publish how far apart the windows are, only
  that they get rarer.
- **expo-background-task** uses WorkManager, so it has the same limit. It loads
  the app's JavaScript for each run ([Expo][expo-bg]).
- **Exact alarms** can fire in Doze with `setExactAndAllowWhileIdle`, at most
  once every nine minutes per app ([Doze][doze]). The alarm doesn't lift Doze's
  network block by itself, so the app still needs the battery exemption.
- **Standby buckets** limit apps further. A "rare" app gets 10 minutes of jobs a
  day and no background network. A "restricted" app gets one batch of jobs a day
  ([limits][limits]). Android 13 and later can restrict an app after 8 days
  without use ([buckets][buckets]).
- **The battery exemption** ("Unrestricted" in the app's battery settings) gives
  network access and wake locks in Doze ([Doze][doze]) and lifts the bucket
  limits ([buckets][buckets]). Every option below needs it.
- **Samsung** puts apps to sleep after about 3 unused days if they use too much
  battery, and into deep sleep after about 16. The "Never sleeping apps" list
  prevents both. From One UI 6, Samsung says foreground services that follow
  Android's rules work as intended ([Samsung][samsung]).

For a 15-minute tick, expect about 8 minutes on average and a little over 15 at
worst while the phone is in use or exempt. Without the exemption, a phone lying
still overnight can be hours late. These delays are estimates.

## 2. The options

| | 15-minute tick | Exact alarms | Foreground service | Service and tick |
|---|---|---|---|---|
| Typical delay | about 8 min | about 5 min | seconds | seconds |
| Worst delay | hours without the exemption | 9 min or more in Doze | until restarted, if it dies unnoticed | about 15 min if the service dies |
| Battery (estimate) | lowest | higher, wakes the phone each time | low to medium, must be measured | about the same as the service |
| What the user sees | only alerts | only alerts | a quiet permanent entry | a quiet permanent entry |
| Special permission | none | exact alarms | special-use service | special-use service |
| Reboot | continues if the job is persisted | must be set again at boot | must be started at boot | both |
| App update | scheduled again by our receiver | same | started again by our receiver | both |
| Force stop | nothing runs until the app is opened | same | same | same |
| Tailscale off | fails, tries again next time | same | waits for the network | both |

All four also need permission to show notifications, which is off by default on
new installs ([permission][perm]).

- The service type must be `specialUse`. `dataSync` stops after 6 hours a day
  ([timeouts][timeout]) and can't start at boot ([Android 15][a15t]).
  `specialUse` is on neither list. Google Play reviews it, which doesn't affect a
  sideloaded app ([types][types]).
- A service may start from the background after a reboot, after an app update, or
  when the app has the battery exemption ([rules][bgstart]).
- The user can swipe the permanent entry away on Android 14 and later without
  stopping the service ([Android 14][a14]). Stop under "Active apps" ends the
  whole app, but its scheduled jobs still run ([stopping][stop]). The tick must
  not restart a service the user stopped that way. It can read the reason from
  `ApplicationExitInfo`.
- A force stop also cancels pending intents ([Android 15][a15]).

## 3. Tailscale during Doze
Probably yes, and it must be tested. Tailscale runs its VPN as a foreground
service ([manifest][ts-manifest]), and Android lists no network restriction for
an app running one ([limits][limits]). I found no Tailscale page that promises it
works in Doze.

Open reports show what to plan for:
- After a few idle minutes, the first connection to a Mac sometimes stalled for
  9 to 16 seconds ([issue 22746][ts-stall]). A check needs a 25-second timeout.
- One phone lost all tailnet traffic when it moved from Wi-Fi to mobile data
  ([issue 19783][ts-wifi]).
- One phone used much less battery with Tailscale off, but the cause wasn't
  proven ([issue 21932][ts-drain]).

Set Tailscale to Unrestricted too, and turn on Always-on VPN. Android then starts
it at boot and keeps it running ([VPN][vpn]). Leave "Block connections without
VPN" off.

## 4. What the phone asks
The current socket doesn't suit this. It pings every 10 seconds and drops a phone
that is silent for 25, which would keep waking the phone.

### Contract additions
- `GET /alerts?after=<cursor>&wait=<seconds>`, behind the same two locks as
  `/ws`. `wait` is 0 to 300.
- The answer is
  `{environment: {id, name}, cursor, alerts: [{id, terminal, kind, name, since}]}`.
  `kind` is `needs_you` or `finished`.
- `hello` adds `alerts` to `features`. An older bridge answers 404, and the phone
  then shows that this machine needs an update for notifications.

`alerts` is always the full list of what is open now. The tick sends `wait=0`. The
service sends `wait=300`, and the bridge answers as soon as the list differs from
the cursor, or when the time is up. The cursor includes an id made when the
bridge starts, so a restarted bridge answers at once. Revoking a phone ends its
open requests.

### Rules in the bridge
- `blocked` and `error` become `needs_you`. `done` becomes `finished`.
- Helpers follow the Inbox: a finished helper makes no alert, and a blocked one
  does.
- The alert id is made from the terminal, its start time, the status, its kind
  and `since`. A new question after an answer therefore gets a new id.
- An alert opens after its state has lasted 10 seconds, so a prompt answered
  straight away at the desk doesn't buzz the phone. The 10 seconds is a guess to
  adjust.

### Rules on the phone
- For each machine, the phone stores the cursor and the ids it has already shown.
- A new id posts a notification. A known id does nothing, even if the user swiped
  it away. An id that is gone from the list clears its notification. This also
  covers an agent answered on the desktop.
- A missed tick loses nothing that is still open. Something that opened and closed
  between two ticks is never shown.
- The tick and the service take a lock per machine. The alert id is also the
  notification tag, so a crash can't produce a duplicate.
- The first check after pairing records what is already open without a sound.
- A machine that doesn't answer keeps its alerts and stored ids. It never blocks
  the others, because they are asked in parallel. The service tries it again at
  the next tick, when the network changes, or when the app opens.
- A 401 stops the checks for that machine and clears its alerts until it is
  paired again. Removing a machine does the same.
- No alert is posted for the agent that is open on screen. Opening an agent clears
  its alert.

A tap opens `missioncontrol://agent?environment=<id>&terminal=<address>`.
`src/app/navigation.tsx` ignores every link except `pair` today, so it needs one
more case. The link only navigates and never sends anything to an agent.

Herdr documents that `done` turns to `idle` once someone looks at the agent, and
an earlier note saw that change in the core. Confirm that it reaches the bridge.
If it doesn't, finished alerts won't clear when read on the desktop.

## 5. Where the code lives
- **Bridge:** `extras/bridge/src/server/alerts.mjs` and a route in `server.mjs`.
- **Phone:** a new Kotlin module, `extras/mobile/modules/mc-alerts/`, with the
  check, the job, the service, the boot and update receiver, and the notification
  channels.
- **JavaScript:** passes the machine list to the module, asks for permissions and
  handles the tap. The Machines screen gets the notification settings and shows
  when each machine was last checked.

Kotlin alone is better than JavaScript here. It starts faster, uses less memory
and doesn't depend on the app's JavaScript being loaded. The bridge decides what
counts as an alert, so no Inbox rules are copied into Kotlin.

It needs no new dependency. Android's own `JobScheduler`, `HttpURLConnection` and
Keystore are enough. `expo-notifications` would add Firebase's library to the app
even if we never used it ([build file][expo-gradle]).

The desktop needs no change, because Herdr already posts its own notifications
there. Put that in the plan, as `AGENTS.md` asks.

## 6. Security
- The token opens a shell on the machine, so treat the module's copy with the same
  care as the first.
- `expo-secure-store` encrypts the token in a private format. Reading that from
  Kotlin could break with an Expo update. JavaScript should hand the token to the
  module, which encrypts it with its own Keystore key. Pairing, re-pairing and
  removing a machine must update both copies.
- The key must not require an unlocked phone, or checks would fail while it is
  locked. After a reboot, the stored data is unavailable until the first unlock
  ([Direct Boot][boot]), so no alerts arrive before then.
- A second token limited to `/alerts` was considered. It adds little, because both
  tokens would sit in the same app storage.
- Requests go only to the saved `https` address and don't follow redirects. Tokens
  and alert text are never logged.
- The lock screen shows "An agent needs you" or "An agent finished". The agent and
  machine names appear after unlocking, using `VISIBILITY_PRIVATE` and a public
  version ([lock screen][lock]). The agent's message and question are not sent in
  the alert at all.

## 7. Build and test

### What could go wrong
- The service may use more battery than expected, mostly by keeping Tailscale
  busy. If so, use the tick alone, or run the service only at chosen hours.
- A held request can look alive after a machine sleeps or a network changes. The
  tick finds that and restarts it.
- Tailscale Serve might cut a request held for 5 minutes. If it does, shorten the
  wait.
- Samsung or Android updates can change the battery settings. The Machines screen
  should warn when the exemption is missing or a check is overdue.
- Targeting Android 17 adds a local network permission ([local network][lan]). The
  app targets 36 now. Check whether tailnet addresses count before raising it.

### Order
1. Change the contract, then build the bridge route with tests.
2. Build the Kotlin check, the 15-minute job, the notifications and the tap.
3. Add permissions, battery settings and the last check time to Machines.
4. Use it for a few days and note the delays.
5. Add the service, then compare battery over two similar days.
6. Update `PLAN.md`, `TODO.md` and `docs/setup/mobile.md`. The plan still says
   Firebase wakes the phone.

### On the phone
Run these over wireless debugging, because charging turns the limits off.
`<app>` is the package name in `app.json`.

1. Block an agent and time the alert with the screen on, then after an hour with
   the screen off.
2. Force Doze with `adb shell dumpsys deviceidle force-idle` and block an agent
   again. End with `adb shell dumpsys deviceidle unforce`.
3. Run the job now with `adb shell cmd jobscheduler run -f <app> <job id>`.
4. Try a low bucket with `adb shell am set-standby-bucket <app> rare`, with and
   without the battery exemption.
5. Answer on the desktop and check that the alert clears. Swipe one away and check
   that it stays away.
6. Put one machine to sleep while another has a blocked agent.
7. Turn Tailscale off and on, and switch between Wi-Fi and mobile data.
8. Reboot, install an update, press Stop under "Active apps", and force stop the
   app. Compare each with the table in section 2.
9. Tap an alert with the app open, in the background and closed. Check the text on
   the lock screen.
10. Leave the phone overnight, then read the delay and battery use.

## For the user to decide
- Decided on 2026-12-16: a permanent quiet entry in the notification drawer is
  fine, so the service in step 5 gets built.
- Decided on 2026-12-18: one foreground service and no 15-minute job. It
  starts when the app opens and asks every machine about once a minute. The
  sections above still describe the job and haven't been rewritten yet.
- Decided on 2026-12-18 (callout #144): decision and note callouts become
  alerts. After unlocking, a notification shows the callout's title, and a tap
  opens the app. A callout has no answer buttons. This replaces "not sent in
  the alert at all" in section 6 for callout titles.
- Decided on 2026-12-18 (callout #146): no notification has buttons. A
  permission prompt opens the agent in the app, like every other alert, so
  the module never sends anything to an agent. David first picked Approve
  and Deny buttons and withdrew that the same day.
- Proposed on 2026-12-18, not yet confirmed by David: the service also checks when the screen
  turns on, when the phone unlocks and when the network changes.
- Decided on 2026-12-18 (callout #145): decision callouts, blocked agents and
  errored agents alert with sound. Finished lead agents and note callouts
  alert without sound. Finished helpers and working agents post nothing.
- Decided on 2026-12-18 (callout #150): a receiver also starts the service
  after a reboot, once the phone has been unlocked, and after an app update.
- Open on MC-16: a held request or a plain timer (#149).

[work]: https://developer.android.com/develop/background-work/background-tasks/persistent/getting-started/define-work
[doze]: https://developer.android.com/training/monitoring-device-state/doze-standby
[expo-bg]: https://docs.expo.dev/versions/latest/sdk/background-task/
[limits]: https://developer.android.com/topic/performance/power/power-details
[buckets]: https://developer.android.com/topic/performance/appstandby
[samsung]: https://developer.samsung.com/mobile/app-management.html
[perm]: https://developer.android.com/develop/ui/compose/notifications/notification-permission
[timeout]: https://developer.android.com/develop/background-work/services/fgs/timeout
[a15t]: https://developer.android.com/about/versions/15/behavior-changes-15
[types]: https://developer.android.com/develop/background-work/services/fgs/service-types
[bgstart]: https://developer.android.com/develop/background-work/services/fgs/restrictions-bg-start
[a14]: https://developer.android.com/about/versions/14/behavior-changes-all
[stop]: https://developer.android.com/develop/background-work/services/fgs/handle-user-stopping
[a15]: https://developer.android.com/about/versions/15/behavior-changes-all
[ts-manifest]: https://github.com/tailscale/tailscale-android/blob/main/android/src/main/AndroidManifest.xml
[ts-stall]: https://github.com/tailscale/tailscale/issues/22746
[ts-wifi]: https://github.com/tailscale/tailscale/issues/19783
[ts-drain]: https://github.com/tailscale/tailscale/issues/21932
[vpn]: https://developer.android.com/develop/connectivity/vpn
[expo-gradle]: https://github.com/expo/expo/blob/main/packages/expo-notifications/android/build.gradle
[boot]: https://developer.android.com/privacy-and-security/direct-boot
[lock]: https://developer.android.com/develop/ui/compose/notifications/create-notification
[lan]: https://developer.android.com/privacy-and-security/local-network-permission

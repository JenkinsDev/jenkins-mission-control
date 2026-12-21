# Mission Control mobile

Expo SDK 58 Android app, TypeScript, package `us.jenkinsdev.missioncontrol`.
`src/core/` is the data layer, `src/ui/` the shared pieces, and the rest is
the test app and its native modules, `modules/t3-terminal` and
`modules/t3-composer-editor` copied from pingdotgg/t3code (MIT, T3 Tools Inc.).

## Build

```sh
npm install
npx expo prebuild --platform android   # android/ is generated and ignored
cd android
./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a
```

Output: `android/app/build/outputs/apk/release/app-release.apk`. The release
APK bundles the JS, runs without Metro, is signed with the debug key, and
has arm64-v8a only. The debug build is the same command with
`assembleDebug`.

## App config

`app.config.js` holds the Expo config. Two environment variables change it
at prebuild time:

- `MC_ANDROID_PACKAGE` sets the Android package. The default is
  `us.jenkinsdev.missioncontrol`. A fork sets its own and registers that
  package in its own Firebase project.
- `MC_GOOGLE_SERVICES` points at the Firebase `google-services.json`. Without
  it the config looks for
  `$XDG_CONFIG_HOME/mission-control/mobile/google-services.json`, then
  `~/.config/mission-control/mobile/google-services.json`. The file is used
  only when it exists and never sits in the repo. A build without it works
  and has no notifications.

Run `npx expo prebuild --platform android` again after changing either one.

## Notifications

A machine's bridge sends a Firebase push that carries only the machine's id.
The push runs the task in `src/app/alert-task.ts`, which asks that machine's
`GET /alerts` and posts or clears notifications to match
(`docs/contracts/mobile.md`, "Alerts and pushes"). The pieces:

- `src/core/alerts.ts` remembers, per machine, the alert ids the phone has
  shown, so a known alert never posts twice.
- `src/app/alert-sync.ts` fetches `/alerts` with the machine's saved address
  and token, with a 25 second timeout, and turns the answer into posts and
  clears. A 401 forgets the machine and clears its notifications.
- `src/app/alert-links.ts` has the notification text, the two channels and
  the links a tap opens: `missioncontrol://agent?environment&terminal` and
  `missioncontrol://callouts?environment&callout`.
- `src/app/notifications.ts` uses `expo-notifications`. It posts with the
  alert's tag as the identifier, so posting again replaces. While the app is
  open it gives each machine whose hello lists `push` this phone's FCM token
  with `push.register`, asks for the permission once on the first launch, checks every machine when the app opens or comes
  back, and clears a removed machine's notifications. The agent open on
  screen gets no notification, and opening an agent clears its own.

There are two Android channels. "Needs you" has sound and high importance,
for agents that need you and decisions. "Updates" has no sound, for
finished agents and notes. Both are private, so the lock screen hides the
text when Android is set to hide sensitive content there.

## Test screen

Three parts, with a small log of the bytes each key produces:

1. Native terminal in local echo mode. Typed bytes are echoed by the app:
   CR becomes CRLF, DEL becomes backspace, control bytes show as `^X`.
2. Native terminal connected to a bridge. Type the bridge URL and token and
   press Connect. The app sends `hello` and subscribes to state, then lists
   the bridge's terminals with name, program and cwd. Nothing opens until
   one is tapped; tapping a terminal opens only that one in control mode,
   including after a reconnect or state update.
3. Native message box. Changes, paste, submit and focus events are logged.

Tap a terminal (or the `keys→` button) to choose where the key bar sends keys.
Edit `src/keys.ts` to change the key bar; it is the only list. The UI Gallery
button in the header opens `src/ui/Gallery.tsx`, showing every shared piece
and state with made-up content.

## Terminal bytes

The bridge sends terminal output as binary frames `[stream u32 LE][bytes]`
and takes input as base64 in `terminal.input`. The app never turns output
into a JavaScript string. It keeps the frame payload as raw bytes, base64
encodes it without decoding UTF-8, and calls the native view's
`writeOutputBase64(data, reset)`. The native side decodes straight to a
`ByteArray` and feeds it to libghostty-vt, whose stream parser carries a
partial UTF-8 code point across chunks. Replay history in
`TerminalOutputBuffer` is also raw bytes, trimmed only at UTF-8 boundaries.

Terminal input goes the other way: the native view emits a JavaScript string
from Android's input pipeline (including DEL bytes for IME deletes and CR for
Enter), the app encodes it as UTF-8, base64s the bytes, and sends them in
`terminal.input`.

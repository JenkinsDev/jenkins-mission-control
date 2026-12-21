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

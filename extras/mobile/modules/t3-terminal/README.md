<!-- Copied from pingdotgg/t3code (MIT, T3 Tools Inc.) -->
# T3 Mobile Terminal Native Module (Android copy)

Android-only copy of T3 Code's Expo terminal module. It uses upstream
`libghostty-vt` for terminal state, parsing, reflow and scrollback. The
Kotlin view draws snapshots on a Canvas, and the JNI bridge in
`android/src/main/cpp/` feeds bytes to the library.

The Android shared library for arm64-v8a is in `android/src/main/jniLibs/`.
The ghostty headers used by the JNI build are copied into
`android/src/main/cpp/include/`. The iOS sources and XCFramework are not
included.

Changes from upstream:

- `writeOutputBase64(data, reset)` accepts base64 encoded bytes, so JS never
  decodes terminal UTF-8 itself.
- A read-only view keeps the shared grid's full size and shows its bottom-left
  corner, and a drag moves around it. Upstream clamps the grid to the view.
- A drag on a full-screen program is sent to it as a mouse wheel or arrow keys.
  The keyboard opens on a tap instead of on touching down.
- `CMakeLists.txt` includes the local header copy.
- `expo-module.config.json` lists Android only.

Vendored Ghostty revision and licence details are in
`THIRD_PARTY_NOTICES.md` and `android/src/main/cpp/include/ghostty-vt.LICENSE`.

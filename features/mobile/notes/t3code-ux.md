<!-- Research by a DeepSeek agent on pingdotgg/t3code @ 9faab3bc (2026-12-16, MIT). Start with t3code.md, which says what the lead checked. -->

# UX, mobile interface and stack choice (T3 Code)

## Best finds

1. **The web app already does phone-browser hygiene; copy its meta and CSS, but it is not an offline PWA.**
   `viewport-fit=cover, interactive-widget=resizes-content` (`apps/web/index.html:5-6`), a
   `standalone` manifest (`apps/web/public/manifest.webmanifest:7`), safe-area utilities
   (`apps/web/src/index.css:1228-1237`) and
   `--font-size-prompt-touch: max(..., 16px)` with the comment "iOS zooms into any input under 16px
   on focus" (`apps/web/src/index.css:146-147`). Grep found no service-worker registration in
   `apps/web/src`, so installability comes from the manifest only. **COPY** for our PWA.

2. **Android keyboards lie: they lose the hide event on backgrounding.**
   "Android can lose IME hide callbacks on backgrounding. Quarantine translation on resume unless
   focused input retained its keyboard" (`apps/mobile/src/features/threads/ThreadDetailScreen.tsx:523`).
   They mark keyboard state suspect on `AppState` active (`:527-539`), clear it only on a fresh
   native keyboard report (`:541-545`), and disable the sticky composer until then (`:1136-1139`).
   On web they detect the keyboard from `visualViewport` height drop >150px, using the
   VirtualKeyboard API only when it exposes geometry, "Chromium can expose the API while withholding
   geometry outside overlay mode" (`apps/web/src/lib/softwareKeyboard.ts:27-34, 40-58`). **IDEA**
   for both our PWA and any wrapper.

3. **A good mobile chat composer needed a fully custom native text editor.**
   `apps/mobile/src/native/T3ComposerEditor.native.tsx` wraps per-platform editors; Android is a
   custom `EditText` inside an Expo module (`apps/mobile/modules/t3-composer-editor/android/.../T3ComposerEditorView.kt`).
   Quirks it works around: "IMEs can send Return from device 0 without FLAG_SOFT_KEYBOARD, so only a
   real alphabetic keyboard counts" (`:785-786`); "No composing-text guard: some IMEs keep a composing
   region over the last word while hardware typing" (`:762-763`); "Re-applying an unchanged selection
   resets the keyboard's suggestion state" (`:425-426`); React Native ignores `requestLayout`
   (`:54`). **AVOID** assuming a plain `<textarea>` gives a polished composer; budget for IME
   composing, paste interception and hardware-keyboard Enter (`:833-881`).

4. **Send-while-working is an explicit Queue vs Steer choice.**
   Follow-up behaviour defaults to `steer` (`apps/mobile/src/lib/followUpBehavior.ts:5`). While a turn
   runs, the send button becomes Queue or Steer with a long-press menu offering "Queue / Run after
   the current turn", "Steer now / Interrupt what the agent is doing", "Restart turn / Start the turn
   over with this message" (`apps/mobile/src/features/threads/ThreadComposer.tsx:224-234, 256-278`;
   label logic `apps/mobile/src/features/threads/composerSendPresentation.ts:32-69`). Slash commands
   wait for the turn to end instead of steering (`docs/user/composer.md:52`). Empty composer shows
   Stop when the thread can stop (`ThreadComposer.tsx:336`). **IDEA**: our proxy types into a
   terminal, so "steer" is just typing, "queue" needs a proxy-side hold; expose the distinction.

5. **Home does not sort by attention; it sorts by sections and marks status on each row.**
   Section precedence: snoozed -> settled -> pinned -> working -> active
   (`packages/client-runtime/src/state/threadList.ts:124-130`). Working means running and not waiting
   on approvals/input/plan/subagent (`packages/client-runtime/src/state/threadInbox.ts:23-38`).
   Mobile order is Pending tasks, Pinned, Active, then collapsible Working, Snoozed, Settled shelves
   (`apps/mobile/src/features/threads/threadList.ts:631, 862-901`); Working is below Active and collapsed
   by default (`apps/mobile/src/features/threads/use-thread-list-shelf-preferences.ts:18-20`).
   Active sorts by return time with the Working shelf on (`threadInbox.ts:105-114, 134-140`), and
   Working by user's last send (`:147-162`). Attention lives in row status: approval > input >
   guest request (`packages/client-runtime/src/state/threadStatus.ts:71-83`); a thread waiting only
   on outside user action reads "Needs you" (`:57-69`, label
   `apps/mobile/src/features/threads/thread-list-items.tsx:206-212`). Attention rows never recede,
   busy/read rows do (`threadStatus.ts:120-143`); an opened failure settles back to ready (`:112-118`).
   **IDEA**: separate status from ordering; T3 users could miss a "Needs you" row buried in Active.

6. **Terminal keys and Enter semantics for our live-terminal prompt.**
   Terminal toolbar: arrows, esc, tab, cmd/ctrl (mac) or ctrl/alt, `~/|/-` and clear
   (`apps/mobile/src/features/terminal/ThreadTerminalRouteScreen.tsx:602-626`). Key comment: "Terminal
   Enter is CR. LF is Ctrl+J and raw-mode TUIs can treat it as J" (`NativeTerminalSurface.tsx:182-183`);
   fallback text field sends `\r` and has a Ctrl-C button (`:196-199`). **COPY** the key set and `\r`.

7. **Thread rows: swipe actions gated on scroll, with a full-swipe action and haptic arming.**
   Right-swipe reveals one or two 58pt actions; vertical scroll disables swipes "Trackpads can start
   pans mid-momentum, bypassing failOffsetY" (`apps/mobile/src/features/home/thread-swipe-actions.tsx:162-166`);
   full swipe past ~58% arms and fires primary (or Delete) with a medium haptic (`:296, 464-491`).
   Rows are recycled, so swipe state resets in place (`:372-379`); Android drops `simultaneousWith`
   because "on Android touch it lets a diagonal swipe scroll the list" (`:593-595`). **IDEA** for
   Inbox: swipe to snooze/archive, long-press/chevron for the full menu.

8. **Documented performance traps.** (a) Reanimated `withRepeat` commits to the shadow tree every
   frame and starves React commits, freezing the screen; use RN `Animated` with
   `useNativeDriver: true` (`docs/internals/16_performance-regressions.md:202-209`). (b) Nitro runs JS
   on the main thread; during cold start each scheduler turn waits 40-75ms (`:177-186`). (c) Web:
   a full-viewport grain overlay "forces the compositor to re-blend every frame any animation
   produces" (`apps/web/src/index.css:1944-1947`). (d) Mobile release builds silently ship React
   Compiler bailouts (`docs/internals/13_mobile-development.md:17-19`). **AVOID** ambient looping
   animations and idle overlays in the PWA.

## How it works

**Composer.** Drafts, attachments and offline queue survive restarts (`docs/user/composer.md:56`).
Editing a queued message loads it back into the composer without losing the current draft (`:161`).
Queued messages appear above the composer and a sheet (`ThreadQueueControl.tsx:143`, master
`docs/user/composer.md:158`) with Send now / Edit / Remove (`ThreadQueueControl.tsx:351-373`);
a held queue shows "Queue paused" and Resume (`:270-289`). Attachments: camera, photo library, files
and system share-sheet import (`ComposerAttachmentButton.tsx:13-14`; `docs/user/composer.md:29`); uploads resume on reconnect
(`docs/user/composer.md:56`). Slash/skill/path triggers are parsed in shared code
(`packages/shared/src/composerTrigger.ts:4, 166-183`) and the menu includes `/model`, `/side`/`/btw`,
`/clear` only at message start plus provider commands (`use-composer-command-menu.ts:134-211`).
Voice: on-device dictation by default on mobile, no send while dictating, edits kept (`docs/user/voice-input.md:23, 40-41`).

**Composer above the Android keyboard.** The composer and cards sit in a `KeyboardStickyView`
(`ThreadDetailScreen.tsx:1764-1776`) whose offset is the bottom safe inset (`:618`); question and
approval cards bound their height on the UI thread from `useReanimatedKeyboardAnimation`
(`:1162-1192`). Android height is measured from the laid-out view because "Android lays the screen
out below its opaque header and reports a zero header height" (`:1149-1152`). Composer height is
sampled on layout and committed after a settle timer, not every frame (`:600-611`). On Android the
keyboard is not translated on resume when suspect (`:523-545, 1136-1139`). Nitro instead follows
`keyboardLayoutGuide` in a native layout pass because JS keyboard events "arrive late and with the
wrong curve" (`apps/mobile-nitro/README.md:44-46`).

**Navigation and gestures.** Two intents: select replaces the active detail, drill-in pushes so
Back returns; navigating to Thread/PR is lint-rejected (`docs/internals/12_mobile-navigation.md:9-19`).
Routes declare a preset (`pageRoute`, `sheetRoute`, `modalRoute`, `immersiveRoute`) that owns
presentation per platform (`apps/mobile/src/features/layout/route-options.ts:8-11, 54-62, 100-142, 152-170`).
Android form sheets cannot host a keyboard-driven composer, so those use card or full-screen
(`:81-84, 109-115`). Back gestures: sheets have `gestureEnabled: true`, immersive routes false
(`:107, 164`); horizontal scrollers at their leading edge must yield to the back gesture
(`12_mobile-navigation.md:32`); Android predictive back is enabled (`apps/mobile/app.config.ts:319`).
iOS is native stack with a fork of `react-native-screens`; Android never shows the native header,
every bar is drawn in JS (`11_mobile-layout.md:40-44`).

**Tablet and foldable.** Five layers: router, workspace shell, feature screens, design system,
native; a screen never asks platform or width (`docs/internals/11_mobile-layout.md:13-44`).
Breakpoints: compact under 600 wide or 600 tall, medium 600-720, expanded >=720; inspector becomes
a sheet when it does not fit (`apps/mobile/src/lib/layout.ts:9-11, 98-150`; `11_mobile-layout.md:19-24`).
Foldables report a hinge; the list pane width snaps to the hinge so neither pane straddles the crease
(`layout.ts:177-196`; `apps/mobile/src/native/AndroidHingeObserver.android.tsx:15-29`). Traps:
Android renders Home twice, and hidden native panes keep their bars in the window (`11_mobile-layout.md:50-57`).

**Custom frontends.** Desktop-only: View -> Use Custom Frontend, paste a Vite dev URL or a build
folder; the window reloads, servers and connections keep running (`docs/user/custom-frontends.md:3, 23-28`).
Live edits work for an agent editing the checkout, and there is always a way back: the desktop menu
can restore the bundled frontend even if the page is blank (`:9-17, 84-86`). It runs with desktop
permissions and warns about code "made later by agents" (`:5`); Tailscale/LAN URLs need fingerprint
confirmation (`:76-80`). Suits an agent editing UI live because the host owns recovery and the frontend
can be any Vite app. For our PWA the equivalent is serving static files from the proxy with a cached
last-good shell; that recovery piece we would have to build.

**Web on phones.** Usable: sidebar becomes a sheet on small viewports (`apps/web/src/components/ui/sidebar.tsx:127, 218, 344`),
the composer collapses on `max-sm` unless focused or multiline (`apps/web/src/components/chat/ChatComposer.tsx:1343, 1351-1357`),
blurs after send when a software keyboard is open (`:2779-2790`), releases overscroll containment while
pinch-zoomed (`apps/web/src/index.css:1935-1938`). No service worker or offline cache was found.

**Nitro next to React Native.** "A trial port of the mobile client to Nitro UI 0.6.1, Margelo's
Hermes renderer with UIKit/AndroidX hosts. React Native is not involved" reusing client-runtime
(`apps/mobile-nitro/README.md:1-15`); no motivation is stated beyond being a trial. Traps: alpha
`ScrollView` sizes content to screen height so long content is unreachable (`:138-141`); `List` lacks
inverted mode, so chat flips with `scaleY: -1` and hides scroll-edge blur (`:148-150`); Android
modules for secure storage and Clerk are stubs (`:125`); builds need macOS arm64 (`:101-102`);
JS on the main thread slows cold start (`docs/internals/16_performance-regressions.md:177-191`).

**Documented web/network mistakes.** Raw tool bodies off snapshots, live command output bypassing
event deltas, skipped history rows recorded as gaps, incremental shell sync
(`docs/internals/16_performance-regressions.md:42-63`); bounded history pages (`:42-53`); README
warns sending too much over websockets, GPU-heavy animations and hard-to-render lists (`AGENTS.md:19-31`,
data only). Mobile benchmarks gate on React commits, not only timing (`:133-175`).

**Triage.** In-app triage asks the server to prepare a session and opens a no-project draft prefilled
with the playbook prompt (`apps/mobile/src/features/triage/useStartTriage.ts:30-33, 78-115`); CLI
fallback is `npx t3 triage` (`docs/user/triage.md:11-18`).

## Does not transfer

- Native stack, `react-native-screens` fork, UIKit header rules, `UISplitViewController` columns and
  native sheets (`11_mobile-layout.md:40-42`, `12_mobile-navigation.md:21-50`).
- `KeyboardStickyView`/Reanimated, native composer module, Expo fingerprint OTA (`apps/mobile/README.md:143-147`),
  home-screen widgets (only the phone app can place them, `docs/user/home-screen-widgets.md:11-13`).
- Server-side queue, provider steering capability, slash-command catalogs (`docs/user/composer.md:40-52, 168-177`):
  our proxy only types into a terminal and reads transcripts.
- Nitro's host modules and native keyboard guide.
- Custom frontends is an Electron window feature; phones get the release or hosted web app.

## Unknown

- Why Nitro was tried is not stated anywhere I opened.
- Whether Next/Android keyboards behave like the RN comments in a PWA textarea; not verified here.
- No line numbers read in `T3ComposerEditor.ios.tsx`; iOS-only quirks not covered.
- Real device keyboard, foldable and gesture behavior was not run; all from code and docs.

# Spec: the background engine

Replace the phone's single aurora shader with the five backgrounds, coloured
by the agents' states and answering touch. The reference is the shader code
in [../design/settings-r1.html](../design/settings-r1.html) (GLSL, the
`COMMON` string and the five `FRAGS`) and its frame loop. Port it to SkSL the
way `extras/mobile/src/ui/Aurora.tsx` ported the first mock: Skia's
fragCoord has y down, so flip y first, and keep `DPR`, `SHRINK` and `k`.

## Already in place
`src/app/background-store.ts` holds the choice (`useBackground()`,
`BACKGROUNDS`, `BackgroundId`). Don't change its exports.

## Files
- `src/ui/background/shaders.ts`: the shared SkSL (hash, noise, fbm, the
  bottom fade and grain, `stateCol`) and the five shaders, keyed by
  `BackgroundId`. One `Skia.RuntimeEffect.Make` per background, made once.
- `src/ui/background/counts.ts` and `src/ui/background/test/counts.test.ts`:
  a pure function from `InboxSnapshot` to
  `{ needs, stalled, read, running }` and the list of agents for Lanterns.
  Rules below.
- `src/ui/background/BackgroundCanvas.tsx`: draws one background at a given
  size. Props: `id`, `width`, `height`, and optional shared values for
  `scroll`, `pan` and touch. Without them it sits still apart from time and
  the state colours. Settings uses it for its full-screen backdrop and for
  the preview cards, so a small canvas must be cheap (draw previews at
  lower density).
- `src/ui/Aurora.tsx`: keeps its name and its place in `navigation.tsx`. It
  reads `useBackground()`, wires the shell's `homeScrollY` and `page` as
  today, adds touch, and draws `BackgroundCanvas` full screen. The bottom
  fade stays.
- `src/app/navigation.tsx`: only the touch handlers on the `tabsRoot` view.
  Nothing else in that file.

## State counts
- Take every card in `inbox.sections`. Count an agent once, by
  `agentKey(card.environment, card.address)`, as `buildHomeData` in
  `src/screens/home/model.ts` does.
- Skip cards whose `offline` is true: a machine that's offline drops out
  until it's back.
- `blocked` is Needs you, `stalled` is Stalled, `done` is To read,
  `working` is Running. `idle` isn't counted, as on Home.
- Colours come from `rd` in `src/ui/tokens.ts`: `needs`, `stalled`, `read`,
  `running`. With no agents counted the light uses the grey from the mock
  (`EMPTY`).
- Lanterns gets up to 8 agents, in the order Needs you, Stalled, To read,
  Running.

## Motion, on the UI thread
All of this runs in the frame callback, eased as in the mock's `frame()`:
- shares of the four states (rate 2), `present` (0 with no agents), energy
  (`0.15 + 0.85 × running share`, or `-0.3` with no agents), alert
  (`sqrt(needs share)`).
- `te`, energy added up over time. Shaders take speed from `t` and `te`,
  never `t × speed`, which jumps when the speed changes.
- Lantern positions and colours per agent, each with its own seed, so a
  count change doesn't reshuffle the rest.
- Keep today's time accumulation (the frame callback re-registers on
  re-render).

## Touch
The background takes no touches. On the `tabsRoot` view in `TabsScreen`,
use `onTouchStart`, `onTouchMove` and `onTouchEnd` (they observe and never
claim the responder) to write shared values: finger position as a share of
the screen, whether it's down, and a tap (lifted within 300 ms after
moving less than 8 dp) with its position and start time. Scrolling, page
swipes, sheets and buttons must work exactly as before. Touch strength eases
in at rate 5 and out at 2.5, as in the mock.

## Done when
- `node --test src/ui/background/test/counts.test.ts` and
  `npm run typecheck` pass.
- Each shader compiles in Skia. Check with a test that calls
  `Skia.RuntimeEffect.Make` if that runs under node; otherwise say so.
- Report what you couldn't run on a phone.

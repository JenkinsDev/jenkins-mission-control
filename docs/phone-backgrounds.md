# Phone backgrounds

The phone app draws a moving background under its four pages. There are five
to choose from in Settings: Wake, Curtains, Ink, Shallows and Lanterns. Wake
is the default. This is phone only: the desktop board's sky
(`extras/herdr-app/mods/hd-kanban/sky.js`) is a picture with fading layers,
because Herdr mods can't run shaders.

## What the light shows
Every background is coloured by the agents' states, using the Agents
page's four lanes and their colours from `rd` in `src/ui/tokens.ts`: Needs you,
Stalled, To read and Running. Each state's share of the agents becomes its
share of the light.

- Agents on every paired machine count, once each, the way Agents counts them.
  Agents on a machine that's offline are left out until it's back. Idle
  agents aren't counted.
- With no agents counted, the light turns grey and nearly still.
- The more agents are running, the faster the light moves. The share that
  needs you sets how strong a slow pulse at the top is.
- Lanterns draws one light per agent, up to 8.

The counting is `countStates` in `src/ui/background/counts.ts`.

## Touch, scrolling and swipes
The background never takes a touch. The root view of the pages watches the
finger with `onTouchStart`, `onTouchMove` and `onTouchEnd`, which don't claim
the responder, so lists, swipes, sheets and buttons behave as they would
without it. Holding a finger down stirs the light, and a tap sends a ring
through it. Scrolling a lane and swiping between pages move the light as well.

## How it's built
- `src/app/background-store.ts` keeps the choice and the list of
  backgrounds, and stores the choice on the phone under `mc.background`.
- `src/ui/background/shaders.ts` holds the five SkSL shaders and their shared
  code. `phasesAt` works out every time-driven value in JS and wraps it to one
  turn before it reaches the GPU. Phone GPUs lose precision on large numbers,
  and a background left open for hours would otherwise turn blocky or stall.
- `src/ui/background/BackgroundCanvas.tsx` draws one background at any size.
  Eased values live in a shared value on the UI thread, so the light carries
  on smoothly through re-renders and pauses. Speed comes from energy added up
  over time, so a change in speed never makes the pattern jump.
- `src/ui/Aurora.tsx` draws the chosen background under the pages, and stops
  drawing while another screen is on top.
- `src/screens/settings/` is the Settings screen. It opens from the gear
  beside the Agents title. The background picker is a carousel of live
  previews, and the card in the middle is used at once.

`src/ui/background/test/shaders.test.ts` compiles the shaders with
canvaskit-wasm, which comes with react-native-skia. That is a different Skia
build from the phone's, so it catches most mistakes but not every one.

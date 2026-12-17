# Build spec: phone redesign, phase 1

The design is settled. This turns the final mock into the phone app
(`extras/mobile`), and adds Kanban search to the desktop board
(`extras/herdr-app/mods/hd-kanban`). Five delegates build it, each in its own
files. t94 leads, reviews and integrates.

## The reference
`features/phone-redesign/design/phone-ui-r29.html` is the design. Open it in
a browser to see it move. Earlier rounds are history: where they differ, r29
wins.

The mock is a 390 × 800 phone. **One CSS px in the mock is one dp in the
app.** Pixel perfect means every size, gap, padding, radius, font size, line
height, letter spacing, colour, opacity, shadow and timing in the app is the
mock's value, and every piece of text is the mock's wording. Read the numbers;
never eyeball or guess them.

### Measure, don't guess
`features/phone-redesign/tools/measure.py` prints the computed style and box
of any element in the mock:

```
python3 features/phone-redesign/tools/measure.py ".sec" ".card" --page 0
python3 features/phone-redesign/tools/measure.py ".k2" ".k2 .t" ".k2 .m" --page 2 --all
python3 features/phone-redesign/tools/measure.py ".ch" --setup "ph.querySelector('[data-plus]').click()"
```

`--page` 0, 1 or 2 is Home, Environments or Kanban. `--phone` picks one of
the three phones (default 0). `--setup` runs JavaScript first, with `ph` as
the phone, to open sheets and menus. Boxes are relative to the phone's top
left. Read the mock's CSS too: later blocks (`/* round 28 */`,
`/* round 29 */`) override earlier ones, so measuring is the reliable way to
get the value that wins.

### Translating CSS to React Native
- Fonts: weight 400 is `fontFamilies.regular`, 500 `fontFamilies.medium`, 600,
  650 and 700 `fontFamilies.semiBold` (from `src/ui/theme.ts`). Set
  `fontFamily` only, never `fontWeight`.
- Always set `lineHeight` to the mock's computed value. Where the mock leaves
  it `normal`, use the measured element height for a single line.
- `letter-spacing` in px is `letterSpacing` in dp.
- `rgba()`, `#hex` and opacity carry over as they are. `color-mix(in srgb, A
  p%, B)` is a plain mix: compute the result once and write the hex, with a
  comment showing the inputs.
- `backdrop-filter: blur()` has no cheap equivalent. Use the solid `rd.card`
  colour; cards in the mock are near solid (0.96) for this reason.
- `box-shadow` becomes `elevation` only if it shows; most mock shadows are
  hairline rings, which become a 1 dp border of the same colour.
- Transitions and keyframes: same duration, same curve. The mock's curves are
  `curves.spring` and `curves.ease` in `src/ui/tokens.ts`; use
  `Easing.bezier(...)` with Reanimated. Scroll-linked effects (the orb card,
  the Aurora dimming) run on the UI thread with `useAnimatedScrollHandler`.
- Text that wraps in the mock wraps in the app. Text clamped in the mock
  (`-webkit-line-clamp`) uses `numberOfLines`.
- Icons: the mock's inline SVGs become `react-native-svg` with the same
  path data, size and stroke.

### Tokens
`src/ui/tokens.ts` (exported from `src/ui`) holds the mock's colours
(`rd`), the card radius (`rdRadii`) and the curves. Add a token there only by
asking t94; use literal values from the mock inside your own files
otherwise.

### Real data only
The app shows real data. Where the mock shows something the app has no data
for, stop and report it to t94; never invent a field, label or behaviour.

## Who owns what
Other delegates' files may not exist yet while you work. Code against the
interfaces below; t94 integrates and runs the full type check at the end.

| Delegate | Owns | Must not touch |
|---|---|---|
| shell | `src/app/navigation.tsx`, `src/app/tabs-store.ts`, `src/app/shell.ts` (new), `src/ui/Aurora.tsx` (new), `src/ui/Dock.tsx` (new), `src/screens/plus/` (new) | screen folders other than `plus` |
| home | `src/screens/home/` (new), `src/screens/callouts/` (new), `src/core/callouts.ts` (new) and its test, `src/core/inbox.ts` and its test, `src/app/hooks.ts`, `src/core/core.ts` and `src/core/index.ts` (only to add the callouts store) | the other screens |
| environments | `src/screens/environments/` (new) | `src/screens/spaces/` (reuse its `model.ts` read-only), core |
| kanban | `src/screens/kanban/` | core (use `requestOn`, already added) |
| desktop | `extras/herdr-app/mods/hd-kanban/` | everything else |

Nobody deletes the old Inbox, Spaces or Usage screens; t94 decides on them
after the build.

## Interfaces

### Shell (`src/app/shell.ts`, written by shell)
```ts
export type PageIndex = 0 | 1 | 2;           // Home, Environments, Kanban
export interface Shell {
  page: SharedValue<number>;                 // 0..2, fractional while swiping
  homeScrollY: SharedValue<number>;          // Home's scroll offset in dp
  goTo(page: PageIndex): void;
  openPlus(form?: 'agent' | 'space' | 'card'): void;
}
export const ShellContext: React.Context<Shell | null>;
export function useShell(): Shell;
```
- Pages are `HomeScreen` from `src/screens/home`, `EnvironmentsScreen` from
  `src/screens/environments`, and the existing `KanbanScreen`.
- Home writes `homeScrollY` from its scroll handler; the Aurora reads it.
- The stack routes (Agent, Card, File, Web, Machines, Pair) stay as they are.
- Android back: on Home, leave the app as today; on another page, go to Home.
- Swiping past To do on Kanban moves to Environments (decision #18): Kanban
  calls `goTo(1)` when you pull right from its first column.

### Callouts (`src/core/callouts.ts` and `src/screens/callouts/`, written by home)
Callouts come from each machine's kanban server through the existing
`kanban.request` bridge method; use `kanban.requestOn(machineId, ...)`. REST
and fields: `features/kanban/notes/contract.md`.

```ts
export interface Callout {
  id: number; kind: 'decision' | 'note'; agent: string; card: string | null;
  title: string; body: string; created_at: number; read_at: number | null;
  closed_at: number | null; answer: string | null; options: string[] | null;
}
export interface MachineCallouts {
  machineId: string; machineName: string; online: boolean;
  callouts: Callout[];                       // newest first
  error: string | null;
}
export interface CalloutsSnapshot { machines: MachineCallouts[] }
// in src/app/hooks.ts
export function useCallouts(): CalloutsSnapshot;
export function useCalloutActions(): {
  answer(machineId: string, id: number, answer: string): Promise<void>;
  close(machineId: string, id: number): Promise<void>;
  markRead(machineId: string, id: number): Promise<void>;
};
```
Components exported from `src/screens/callouts/index.ts` for Environments:
`CalloutRow` (one row in the Callouts list, `{ machineId, callout,
onPress }`) and `CalloutSheet` (`{ machineId, callout, onClose }`, the sheet
with the decision block).

A machine that is offline keeps its last list and says so; answering waits
until it is back. An open decision makes its agent "needs you"; an agent
counts once however many decisions it has.

## Data mapping
- **Needs you:** inbox agents that are blocked, plus agents with an open
  decision callout. Decision cards show the callout with its options.
- **Stalled:** agents whose terminal status is `error`. Today the inbox folds
  `error` into blocked; split it out as `stalled` (phase 1 in PLAN.md).
  Interrupted and hung agents come with phase 2.
- **To read:** inbox `done` agents, and unread note callouts.
- **Running:** inbox `working` agents.
- **Environments:** one block per machine from `useEnvironments()`, with the
  usage row (`useUsage()`), the spaces row (`buildSpaces` from
  `src/screens/spaces/model.ts`) and the callouts row for that machine.
- **Kanban:** boards from every machine in `useKanban().boards`, grouped by
  machine in the board menu; calls go through `requestOn`.

## Checks each delegate runs
- `cd extras/mobile && npm run typecheck`: no errors in your own files.
- `node --test` on the tests next to the code you changed.
- A table in `features/phone-redesign/notes/build-<you>.md`: each mock
  element you built, the component that builds it, and the values you took
  (size, padding, font, colour). t94 checks it against the mock.

The user tests on the phone. Nobody starts Metro, an emulator or a build.

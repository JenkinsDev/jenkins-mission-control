# Build: Environments page (rd-environments)

`src/screens/environments/` is the Environments page, page index 1. The mock is
`features/phone-redesign/design/phone-ui-r29.html`, measured with
`features/phone-redesign/tools/measure.py --page 1` (and `--phone 1` for the
open Vega Omega / open Callouts state). One CSS px is one dp.

## Files changed

- `extras/mobile/src/screens/environments/model.ts` (pure data mapping + tests)
- `extras/mobile/src/screens/environments/test/model.test.ts`
- `extras/mobile/src/screens/environments/EnvironmentsScreen.tsx`
- `extras/mobile/src/screens/environments/MachineBlock.tsx`
- `extras/mobile/src/screens/environments/MachineIcon.tsx`
- `extras/mobile/src/screens/environments/StatusDot.tsx`
- `extras/mobile/src/screens/environments/Collapsible.tsx`
- `extras/mobile/src/screens/environments/UWrap.tsx`
- `extras/mobile/src/screens/environments/UsageSection.tsx`
- `extras/mobile/src/screens/environments/SpacesSection.tsx`
- `extras/mobile/src/screens/environments/CalloutsSection.tsx`
- `extras/mobile/src/screens/environments/index.ts`

No other files were touched. Reused read-only: `src/screens/spaces/model.ts`
(`buildSpaces`, `machineIcon`, types), `src/screens/usage/format.ts`
(`meterTitle`, `toolIcon`, `ageText`, `limitLabel`, `resetLabel`),
`src/screens/usage/useNow.ts`, `src/ui` (`rd`, `curves`, `fontFamilies`,
`ProgramIcon`, `resolveSpaceColor`), `src/app/hooks.ts` and
`src/app/routes.ts`. `CalloutRow` / `CalloutSheet` come from
`src/screens/callouts`; `useCallouts` from `src/app/hooks`.

## Value table

| Mock element | Built by | Measured values taken |
| --- | --- | --- |
| `.page .over[data-env]` scroll box | `EnvironmentsScreen` (`ScrollView` content) | padding top 30, bottom 110, horizontal 0; transparent page over the shell backdrop; scroll indicator hidden |
| `envHTML` top spacer `div` | `EnvironmentsScreen` (`topSpacer`) | height 4; first header lands at y 44 (30 + 4 + 10) |
| Block spacing (CSS margin collapse) | `MachineBlock` | first `.sec.bign` margin-top 10 (x 16); between cards gap 18 (card margin-bottom 18 collapsing with next margin-top 10, not 28); last card margin-bottom 18. Mock boxes: header y 44 h 28, bmeta y 76 h 17, card y 105; second header y 539, card y 600 on 390 × 800 mock |
| `.sec.bign` machine header | `MachineBlock`, `MachineIcon` | x 16, width 358, height 28; flex row, align center, gap 9; font 22, weight 700 → `semiBold`, line-height 28, letter-spacing −0.22, colour `rd.text` #f1eff8; `min-width:0`, wraps |
| `.sec.bign svg.i` machine icon | `MachineIcon` | 22 × 22, viewBox 24, stroke `rd.text` #f1eff8, width 2, round caps/joins, fill none. Laptop: `<Rect x=5 y=5 w=14 h=10 rx=1.5/>` + `M3 19h18`; desktop: `<Rect x=3 y=4 w=18 h=12 rx=2/>` + `M9 20h6M12 16v4` |
| `.sec.bign .on` online dot | `MachineBlock` | 8 × 8, radius 4, background `rd.running` #72d0c2, shown only online; absent offline |
| `.bmeta` machine line | `MachineBlock`, `model.machineSummary` | x 16, width 358, height 17; margin 4 16 12; font 13 regular, line-height 17, `rd.faint` #8a889f. Online text `Online · ${agents} agents in ${spaces} spaces`; offline `${spaces} spaces` |
| `.card.env` card | `MachineBlock` | x 12, width 366, margin horizontal 12, margin-bottom 18 on last; radius 14; background `rd.card` rgba(17,18,30,0.96); overflow hidden; no border; no shadow; `backdrop-filter: blur(20px)` dropped per spec, solid `rd.card` used |
| `.uwrap + .uwrap` row divider | `UWrap` (`divider`) | top border 1 `rgba(255,255,255,0.06)`; first row has none (Usage row absent on an offline machine with no usage → Spaces is first) |
| `.urow` accordion row | `UWrap` | padding 13 16, height 65; flex row align center gap 12; text column flex 1, min-width 0 |
| `.urow .nm` row title | `UWrap` | font 15 weight 600 → `semiBold`, line-height 20, `rd.text` #f1eff8 |
| `.urow .meta` row line | `UWrap` | margin-top 2, font 12.5 regular, line-height 17, `rd.faint` #8a889f. Texts: Usage summary; Spaces `${spaces} spaces, ${agents} agents` / `${spaces} spaces`; Callouts summary; words `Usage`, `Spaces`, `Callouts` |
| `.uchev` chevron | `UWrap` | 18 × 18, viewBox 24, path `M6 9l6 6 6-6`, stroke `rd.dim` #a3a1b8, width 2, fill none; rotates 180° when open |
| `.uchev` transition | `UWrap` (Reanimated) | transform 300 ms; CSS `transition: transform .3s` names no curve, so default CSS ease cubic-bezier(0.25, 0.1, 0.25, 1) |
| `.bodyw` open/close animation | `Collapsible` (Reanimated) | 0 → content height, duration 450 ms, curve `curves.spring` cubic-bezier(0.34, 1.3, 0.5, 1); overflow hidden; collapsed height 0 except Callouts 10 (the mock's `0fr` grid keeps the 2 + 8 padding of `.clist`) |
| `.usage` body container | `UsageSection` | padding 2 16 12 (measured final from `.uwrap .usage` / `.env .usage`), gap 12 between accounts; mock height 259 with 2 accounts |
| `.acct` account row & `.an` head | `UsageSection` | account width 334; `.an` flex row align center gap 7, height 18; `.logo` 16 × 16 centred, `ProgramIcon` 13 × 13; title 13.5 weight 500 → `medium`, line-height 18, `rd.muted` #c9c7da. Title from `meterTitle(meter)`; program from `toolIcon(meter.tool)` |
| `.acct > .meta` read line | `UsageSection` | margin-top 3, font 12.5 regular, line-height 17, `rd.faint` #8a889f; real text `Read now` / `Read 5m ago` from `ageText(meter.at, now)`; omitted when there is no `at` |
| `.acct .bars` bars grid | `UsageSection`, `UsageBar` | margin-top 8; 2 equal columns, column gap 12, row gap 12 (pairs in rows, odd row padded with an equal flex spacer); width 334 → each bar 161 on the mock |
| `.bar2 .track` | `UsageBar` | height 6, radius 3, background `rgba(255,255,255,0.08)`, overflow hidden |
| `.bar2 .fill` | `UsageBar` | height 100%, radius 3, width `${percent}%`, background `rgba(233,231,243,0.75)` |
| `.bar2 .cap` | `UsageBar` | margin-top 5, font 12 regular, line-height 16, `rd.faint` #8a889f; bold `b` 12 `semiBold`, line-height 16, `rd.muted` #c9c7da. Line 1 `<b>${percent}% left</b> ${label}` where label is lower-cased except `Fable`; line 2 `Resets ${resetLabel}` |
| Usage row summary | `model.buildMachineUsage` | lowest percent limit across that machine's meters (ties keep first); `${accountTitle} has ${percent}% left ${suffix}` where suffix is `for Fable` or the label lower-cased. Row omitted when the machine has no limits |
| Spaces row default state | `SpacesSection` | open by default (`.uwrap.x` in mock markup); chevron open at 180° |
| `[data-spaces]` list wrapper | `SpacesSection` (`spaceList`) | top border 1 `rgba(255,255,255,0.04)`; width 366; no padding |
| `.slw` space wrapper | `SpacesSection` (`SpaceRow`) | open background `rgba(255,255,255,0.03)`; `.slw + .slw` top border 1 `rgba(255,255,255,0.07)`; height in mock: closed with dots 54 (+1 border), quiet 60 (+1), offline 40 (+1), open Vega Omega 417 |
| `.sl` space row | `SpacesSection` (`SpaceRow`) | padding 10 16, flex row, gap 12; edge height stretches to the text column (34 with dots, 40 quiet, 20 offline) |
| `.sl .edge` colour edge | `SpaceRow` | width 4, radius 2, flex 0 0 auto, background `resolveSpaceColor(space.color)` |
| `.sl .tx` / `.nm` | `SpaceRow` | flex 1, min-width 0; name font 15 weight 500 → `medium`, line-height 20, `rd.text` #f1eff8 |
| `.agdots` agent dots | `SpaceRow` (`AgentDots`) | margin-top 6, flex row wrap, gap 4; one 8 × 8 dot per agent, sorted by display status (stable) |
| `.quiet` no-agents line | `SpaceRow` | margin-top 3, font 12.5 regular, line-height 17, `rd.faint` #8a889f; text `No agents`; shown online when a space has no agents |
| `.dot` status palette | `StatusDot` | 8 × 8, radius 4: `needs` filled `#f0849a`; `stalled` filled `#e8b06a`; `read` filled `#86aaf0`; `running` transparent with 1.8 border `#72d0c2`; `idle` transparent with 1.5 border `#7d7b93` and opacity 0.6. Blocked / open decision → needs; terminal status `error` → stalled; working → running; done → read; idle → idle; open decision overrides all to needs |
| `.envpanel` space body wrapper | `SpaceRow` | padding 0 12 12 32; width 366; opens by tapping the space row; mock open Vega Omega body height 363 |
| `.envpanel .panel` | `SpaceRow` | radius 10, background none, padding 0; content width 322 at x 44 |
| `.pane` agent tile | `SpacesSection` (`AgentPane`) | flex row, align flex-start, gap 10; padding 11 12; margin-bottom 6; radius 10; background `rgba(255,255,255,0.055)`; width 322; tapping opens existing Agent route `nav.agent({ environment, terminal })`; no pressed tint in mock |
| `.pane .dot` | `AgentPane` | margin-top 6 |
| `.pane .tx` / `.n` / `.msg` | `AgentPane` | tx flex 1, min-width 0; name 14 regular, line-height 19, `rd.text` #f1eff8; msg margin-top 2, 12.5 regular, line-height 17, `rd.dim` #a3a1b8, text from `Terminal.message`; empty message keeps the 2 dp gap (mock empty `.msg` contributes only its margin) |
| `.pane` “No agents” tile | `SpacesSection` | same tile padding 11 12, radius 10, background `rgba(255,255,255,0.055)`, margin-bottom 6; text 14 regular line-height 19, colour `rd.dim` #a3a1b8; height 41 + margin 6 in mock |
| `.legend` status legend | `SpacesSection` (`SpaceLegend`) | only on online machines; padding 10 16 12; top border 1 `rgba(255,255,255,0.05)`; flex row wrap gap 12; items row align center gap 5; 8 × 8 dots; label 11.5 regular, line-height 15, `rd.dim` #a3a1b8; labels `You`, `Stalled`, `To read`, `Running` with needs/stalled/read/running dots; height 38 |
| Callouts row | `CalloutsSection` | label `Callouts`; meta summary; closed by default; divider border-top 1 `rgba(255,255,255,0.06)`; row rendered when `useCallouts()` has an entry for the machine; offline keeps the entry's list |
| Callouts row line | `model.calloutsSummary` | open decisions `!closed_at && kind==='decision'` and unread notes `!read_at && kind==='note'`; `${n} open decision(s)` / `${n} unread note(s)` joined with `, `; `Nothing waiting on you` when both 0 |
| `.clist` callouts body wrapper | `CalloutsSection` | padding 2 12 8; width 366; items ordered pending first (`(decision && !closed_at) || (note && !read_at)`), then the rest, each group keeping newest-first order; collapsed body keeps 10 dp (2 + 8 padding) like the mock grid |
| `.clist .cr` callout row | `CalloutRow` from `src/screens/callouts` (not built here) | measured for reference: x 24 w 342, padding 11 12, margin-bottom 6, radius 10, background `rgba(255,255,255,0.045)`; `.t` 14.5 weight 500 line-height 19; `.cst` 12.5 weight 600 margin-top 3 line-clamp 2; `.meta` 12.5 line-height 17 margin-top 2 |
| `CalloutSheet` | `CalloutSheet` from `src/screens/callouts` (not built here) | rendered from `EnvironmentsScreen` when a row is pressed, receives `{ machineId, callout, onClose }`; selected callout is re-read from the live snapshot so answers and read state update the sheet |
| Offline machine presentation | `MachineBlock`, `SpacesSection`, `MachineIcon` | header has no `.on` dot; meta `${spaces} spaces`; spaces row `Spaces`, meta `${spaces} spaces`; space rows show name and colour edge only (no dots, no `No agents`, no panes, no legend); cached spaces still list; opening an offline space shows only the 12 dp envpanel bottom padding as mock's empty panel; usage row still appears only if real cached meters exist; callouts row only if the hook has an entry |
| Backdrop-filter | all cards | dropped per spec; `rd.card` rgba(17,18,30,0.96) is drawn solid |

## Data mapping choices

- Spaces and agents come from `buildSpaces(state)` in
  `src/screens/spaces/model.ts`, read-only. Agents are flattened per space
  across tabs (mock shows no tabs under a space), each with its doing message
  from `Terminal.message`.
- Agent order in dots and tiles is the mock's `sorted`: stable by display
  status in `needs`, `stalled`, `read`, `running`, `idle` order.
- The mock's Environments dots use the same statuses as Home. Blocked becomes
  `needs`; working is `running`; done is `read`; idle is `idle`; a terminal
  whose raw status is `error` is `stalled` (spaces' model folds `error` into
  `blocked`, so raw terminal status is read from the connection state); an
  open decision callout for the agent's address makes it `needs`, overriding
  the others. Unread notes do not change an agent's dot.
- The online machine shows its spaces' cached data; when the connection is
  not `online` the offline presentation above is used. The Usage row is
  built from `useUsage()` meters whose `machines` include this machine; it is
  omitted when there are no meters with limits. The Callouts row is shown
  when `useCallouts().machines` has an entry for the machine.
- `EnvironmentsScreen` calls `core.usage.refresh()` on mount like the old
  Usage screen, so the page has readings even if Usage was never opened.
- Usage summary and bars use the existing Usage format helpers:
  `meterTitle`, `toolIcon`, `ageText`, `limitLabel`, `resetLabel`, and
  percents rounded/clamped 0–100 as the Usage screen does.

## Checks run

- `cd extras/mobile && node --test src/screens/environments/test/model.test.ts`:
  7 tests pass (status mapping and sorting, open-decision override, machine
  and spaces wording, usage summary/accounts/bars, Fable wording and no-limit
  machines, callouts summary plurals, pending ordering).
- `cd extras/mobile && npm run typecheck`: no errors in my files except the
  expected ones from the home delegate's files not existing yet:
  `../callouts` (CalloutRow/CalloutSheet), `../../core/callouts.ts`
  (Callout type), and `useCallouts` missing from `src/app/hooks.ts`. No
  environment-specific type errors.

## Not verified / notes for t94

- No UI, emulator, Metro or device run (out of scope). Visual layout, font
  loading and the accordion/chevron motion were not seen on a screen.
- `CalloutRow` and `CalloutSheet` could not be type-checked against their
  real props because the home delegate's files do not exist yet; they are
  called with `{ machineId, callout, onPress }` (onPress takes no arguments)
  and `{ machineId, callout, onClose }` as in `build.md`.
- The collapsed Callouts body height of 10 dp mirrors the mock's grid/padding
  quirk (`.clist` padding 2 + 8 stays when the grid track is 0fr), and the
  first tile's top 8 dp is clipped the same way the browser clips it. If t94
  prefers 0 when collapsed, remove `collapsedHeight={10}` in
  `CalloutsSection.tsx`.
- Offline machines: the mock's offline machine had no usage or callouts data,
  so its card showed only Spaces. The real page keeps those rows when the
  hooks have cached data for the machine; no invented offline notice or
  last-seen line is shown because the mock has none on this page.

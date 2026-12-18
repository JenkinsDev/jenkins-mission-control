# Build: Home and callouts (rd-home)

`src/screens/home/`, `src/screens/callouts/`, `src/core/callouts.ts`,
`src/app/hooks.ts`, `src/core/core.ts`, `src/core/index.ts`,
`src/core/inbox.ts`. The mock is
`features/phone-redesign/design/phone-ui-r29.html`, measured with
`features/phone-redesign/tools/measure.py --page 0` (and `--setup` for example
states and sheets). One CSS px is one dp.

## Files changed

- `extras/mobile/src/core/callouts.ts` (new) and
  `extras/mobile/src/core/test/callouts.test.ts` (new)
- `extras/mobile/src/core/inbox.ts` and `extras/mobile/src/core/test/inbox.test.ts`
- `extras/mobile/src/core/core.ts`, `extras/mobile/src/core/index.ts`
- `extras/mobile/src/app/hooks.ts`
- `extras/mobile/src/screens/callouts/` (new): `model.ts`,
  `useAgents.ts`, `useNow.ts`, `RichText.tsx`, `DecisionBlock.tsx`,
  `DecisionCard.tsx`, `CalloutRow.tsx`, `CalloutSheet.tsx`, `index.ts`
- `extras/mobile/src/screens/home/` (new): `model.ts`, `HomeCards.tsx`,
  `OrbSummary.tsx`, `HomeScreen.tsx`, `index.ts`

No other files were touched. Reused read-only: `src/screens/agent/links.ts`
(through `useLinks`), `src/screens/agent/useLinks.ts`,
`src/screens/agent/markdown.ts` (`parseInline`, `parseMarkdown`),
`src/app/shell.ts` (`useShell`), `src/app/routes.ts` (`useNav`),
`src/ui` (`rd`, `rdRadii`, `curves`, `fontFamilies`, `ProgramIcon`,
`resolveSpaceColor`, `useKeyboardHeight`), `src/core/protocol.ts`
(`terminalKey`).

## Value table

| Mock element | Built by | Measured values taken |
| --- | --- | --- |
| `GET /callouts?pending=1&limit=500` and `GET /callouts?limit=50` per machine | `core/callouts.ts` | both requests go through `kanban.requestOn`, and the two lists are merged by id, so every pending callout shows and the Earlier lane keeps the newest 50 of any state; response `{ callouts, rev }`; callouts sorted newest first (`created_at` desc, `id` desc); machine entries follow `kanban.getSnapshot().boards` order with `machineId`, `machineName`, `online`, `callouts`, `error`. Refresh on rev change, on reconnect, and first appearance; failure keeps the last list and sets `error`; offline keeps the last list with `online: false`. Actions `answer` / `close` / `markRead` send `PATCH /callouts/:id` with `{ answer }`, `{ closed: true }`, `{ read: true }` and replace the returned callout; no offline queue. |
| `inbox` stalled split | `core/inbox.ts` | `InboxStatus` adds `"stalled"`; terminal `status === "error"` normalizes to stalled (lead and helper), not blocked; sections list keeps the existing positions and appends `Stalled` at index 4 so existing callers keep their indexes. |
| Home page scroll box | `HomeScreen` (`Animated.ScrollView`) | padding top 30, bottom 110; top spacer height 86, margin-top 4; horizontal 0; transparent over shell Aurora. `onScroll` (`useAnimatedScrollHandler`) writes `useShell().homeScrollY = contentOffset.y`. |
| Section wrappers and spacing | `HomeScreen` | margin-top 22 between sections (mock margin collapse: card bottom to next header 22, not 32), header margin 0 16 10; last section margin-bottom 10; cards margin 0 12; gap between cards in Needs you 10 (mock `.card` margin-bottom 10, last one collapsed into next section margin). |
| `.home .sec` section heading | `HomeCards.SectionHeader` | x 16, width 358, height 28; flex row, center, gap 8; font 22 weight 700 → `semiBold`, line-height 28, letter-spacing −0.22, colour `rd.text` #f1eff8; margin 22 16 10 (spacing on section wrapper/header). |
| `.sec .sd` status dot | `SectionHeader` | 10 × 10, radius 5; filled with status colour for needs/stalled/read; running is an empty 10 × 10 circle with 1.8 border in `rd.running` (CSS 1.8; headless Chrome reports 1 device px). |
| `.card` (surface) | `HomeCard` / `DecisionCard` / `EmptyCard` / Home section card | margin horizontal 12; radius 14 (`rdRadii.card`); background `rd.card` rgba(17,18,30,0.96); no border; overflow hidden; `backdrop-filter` dropped to solid `rd.card` per spec. |
| `.home .card > .empty` | `HomeCards.EmptyCard` | padding 14 16; font 14 regular, line-height 18 (measured card height 46 → 28 + 18), colour `rd.dim` #a3a1b8. Texts: `Nothing is waiting on you.`, `Nothing has stalled.`, `Nothing new to read.`, `No agents are working.` |
| `.qa` waiting card | `HomeCards.WaitingCard` | Card radius 14; optional `.band` padding 10 16, font 13 weight 600 → `semiBold`, line-height 18, colour `rd.text`, background `color-mix(space colour 30%, transparent)` → rgba(space, 0.30); `.in` padding 11 16 13. `.who` row gap 6, align flex-start, colour `rd.dim` #a3a1b8, font 13, line-height 18; `.logo` 16 × 16 grid centred, margin-top 1, `ProgramIcon` 13; `.q` margin-top 5, font 15.5 weight 500 → `medium`, line-height 21, colour `rd.text`; `.meta` margin-top 3, font 12.5 regular, line-height 17, `rd.faint` #8a889f, text `${machineName} · ${agentAge}`. Question text is `InboxCard.message` (per t94); links use `InlineRichText`. No command line because the app has no command field. |
| `.qa.co` decision card | `callouts.DecisionCard` | Same card, `.band`, `.in`, `.who`; `.ckind` margin-top 9, font 12 weight 600 → `semiBold`, line-height 16, `rd.needs` #f0849a, text `Decision`; `.co .q` margin-top 2 (15.5 / 21 / medium / `rd.text`); `.clead` margin-top 5, font 13.5 regular, line-height 19, `rd.muted` #c9c7da, first non-list body line; `.co .meta` margin-top 10 (12.5 / 17 / `rd.faint`). Card tap opens `CalloutSheet`; option/send/close/link taps stop propagation. |
| `.dec` decision block | `callouts.DecisionBlock` | `.opts` margin-top 11, column, gap 6; `.opt` padding 10 12, radius 10, border 1.5 rgba(255,255,255,0.1), background rgba(255,255,255,0.04), font 14 weight 500 → `medium`, line-height 19, `rd.text`, text left; selected `.opt.on` border `rd.needs`, background rgba(240,132,154,0.14); textarea hidden until Other/Answer, margin-top 8, min-height 70, radius 10, background rgba(255,255,255,0.06), font 14 regular, padding 10 12, `rd.text`; `.drow` margin-top 8, row gap 8; buttons flex 1 height 40, radius 10, font 14 weight 600 → `semiBold`, background rgba(255,255,255,0.07), `rd.text`; `.b-send` background `rd.needs` #f0849a, colour #2a0d14; default row `Other answer` (or `Answer` when no options) + `Close`; after option pick or Other it becomes `Send` + `Cancel`; Cancel clears selection/text. Disabled (offline) controls get opacity 0.5. |
| `.qa .who` / `.qa .q` / `.qa .meta` ordering | `HomeScreen` model | Needs you first renders decision cards (one per open decision, grouped by agent; an agent counts once in the orb count), then blocked agents without an open decision as waiting cards. Stalled, To read and Running exclude agents with an open decision because an open decision makes that agent “needs you” (mock `view()` overrides status after examples). |
| `.st` stalled row | `HomeCards.StalledRow` | padding 13 14 13 16; flex row gap 12; `.st + .st` top border 1 rgba(255,255,255,0.05); `.mark` 32 × 32, radius 8, background space colour, letter 15 weight 600 → `semiBold`, colour #ffffff; `.tx` flex 1, min-width 0; `.nm` 14.5 weight 500 → `medium`, line-height 20, `rd.text`; `.low` margin-top 4, row gap 10, align center; `.why` flex 1, 12.5 regular, line-height 17, `rd.stalled` #e8b06a, text `Errored · ${agentAge}`; `.st button` height 30, padding 0 13, radius 10, background `rd.stalled`, colour #241806, font 13 weight 600 → `semiBold`, text `Look`; row and button open the Agent route. Retry/Continue left out per t94 (no contract for them yet). |
| `.st.rd` To read rows | `HomeCards.ReadNoteRow`, `ReadAgentRow` | Same `.st` row geometry and mark; `.nm` 14.5 / 20 / medium / `rd.text`; `.meta` margin-top 2 (`.rd .meta`, not 3), 12.5 regular, line-height 17, `rd.faint`. Unread note rows come before done-agent rows. Note text `Note from ${agent.title} · ${calloutAge}`; done agent text `${spaceName} · finished ${agentAge}`. Unread note tap opens `CalloutSheet` (which marks it read); done agent tap opens Agent. Missing agent: no mark, title is `callout.agent`. |
| `.st.run` running row | `HomeCards.RunningRow` | Same row geometry/mark; `.nm`; `.msg` margin-top 3, 13 regular, line-height 18, `rd.dim`; `.run .meta` margin-top 2, row align center gap 6, 12.5 regular, line-height 17, `rd.faint`, logo 16 × 16 with 13 px `ProgramIcon`, text `${spaceName} · ${machineName}`. |
| `.morph` / `.mcard` orb card | `home.OrbSummary` | `morph` absolute inset 0, zIndex 3, pointer-events box-none; `mcard` absolute, bg `rd.card`, border 1 rgba(255,255,255,0.08), radius 14, `backdrop-filter` dropped. Geometry ported from `spy()`: `p = ease(clamp(st / 110))` with `ease(t)=t*t*(3-2*t)`; big `{x:12,y:34−st,w:W−24,h:86}`, small `{x:(W−214)/2,y:10,w:214,h:46}`, y `lerp(max(34−st,−30),10,p)`; radius stays 14. Big card measured at st 0: x 12 y 34 w 366 h 86; at st 55: x 50 y −5.5 w 290 h 66; at st 140: x 88 y 10 w 214 h 46. |
| `.morb` orbs | `OrbSummary.Orb` | Size `lerp(42,32,p)`, centre-y `c.y + lerp(31,23,p)`, x from equal gaps `(c.w − 4·size)/5`; radius `size/2` (21 → 16); font `lerp(18,13.5,p)`, weight 600 → `semiBold`, tabular nums; resting colour status colour, background `color-mix(status 18%, #11121e)` precomputed on JS (`mixHex`), ring border `color-mix(status 45%, transparent)` → rgba(status,0.45) with width `lerp(2,1.5,p)`. Active `.on` when `p ≥ 1` and current section matches: background status colour, text #11121c, ring becomes status colour, 250 ms timing with CSS ease; glow 14 px rgba(status,0.55) approximated with native `shadowColor`/`shadowOpacity` 0.55/`shadowRadius` 7/`elevation` 4. Tap jumps to `sectionY − 44` with animated scroll. |
| `.mlbl` orb labels | `OrbSummary.OrbLabel` | Labels `You`, `Stalled`, `To read`, `Running`; font 12 weight 500 → `medium`, line-height 16, colour `rd.muted` #c9c7da, nowrap, centred over orb; top `cy + size/2 + 7·(size/42)`; scale `size/42` from top centre; opacity `max(0, 1 − p·1.6)`. Measured at st 0: top 93, scale 1, opacity 1; at st 55: top 46.2, scale 0.881, opacity 0.2. |
| `.curl` current section name | `HomeScreen` | Absolute top 60, left/right 0, zIndex 4, centred; font 13 weight 600 → `semiBold`, line-height 17; colour current section status colour; text current section title (`Needs you`, `Stalled`, `To read`, `Running`); opacity 0 → 1 when `st ≥ 110` with 200 ms CSS ease; section choice follows mock `spy()` (last `sec` with `sectionTop − 100 ≤ st`, else last section at bottom `st + viewport ≥ contentHeight − 4`). |
| `.pscrim` top scrim | `HomeScreen` | Absolute top 0, height 120, zIndex 2, pointer-events none; SVG vertical gradient #0b0c14 solid through 84 px (70 %) to transparent at 120 px; opacity = `p` (same smoothstep as orb progress, no transition). |
| `.nsheet` / `.nsheet .sh` callout sheet | `callouts.CalloutSheet` | Overlay absolute inset 0, zIndex 25, dim rgba(6,7,12,0.6) fading 250 ms CSS ease; sheet absolute left/right/bottom 0, max-height 86 %, radius 20 20 0 0, background #12131f, top border 1 rgba(255,255,255,0.08), padding 10 18 26, slide in/out 420 ms `curves.spring`; backdrop/Android back close; scrolling sheet content. |
| `.grab` sheet handle | `CalloutSheet` | 40 × 5, radius 3, rgba(255,255,255,0.2), margin-bottom 12, centred. |
| `.cdh` / `.cst` state line | `CalloutSheet` | font 12.5, line-height 17; needs `rd.needs` weight 600 → `semiBold`; unread note `rd.read` weight 600; done `rd.faint` weight 500 → `medium`; sheet labels `Open decision`, `Unread note`, `Answered`, `Closed without an answer`, `Note, read` (mock truncates Answered to `Answered` in the sheet). |
| `.sh h3.ct` sheet title | `CalloutSheet` | margin 4 0 6; font 20 weight 600 → `semiBold`, line-height 26, colour `rd.text`; markdown links tappable underlined in text colour. |
| `.cwho` agent line | `CalloutSheet` | row align center gap 7; logo 16 × 16 with 13 px `ProgramIcon`; font 13.5 regular, line-height 18, `rd.muted`. cwho 2 px top is collapsed into h3 margin-bottom 6 (measured 6 px gap). Missing agent shows callout agent id with no logo. |
| `.meta` sheet line | `CalloutSheet` | margin-top 3, font 12.5 regular, line-height 17, `rd.faint`; text `${spaceName · }${machineName} · ${calloutAge}`; offline adds `${machineName} is offline` (mock has no offline style; meta typography used). |
| `.mdb` markdown body | `callouts.CalloutBody` / `RichText.tsx` | margin-top 12, margin-bottom 8 (collapses the mock's last block margin 8 with 4); base font 14 regular, line-height 20, `rd.muted`; paragraphs/list blocks gap 8; unordered/ordered lists padding-left 18, markers hanging outside, item margin-bottom 4; inline code font 12.5 mono, background rgba(255,255,255,0.07), padding 1 4, radius 4; bold `semiBold` in `rd.text`; links underline in surrounding colour. Reuses chat `parseMarkdown`/`parseInline` + `useLinks(terminalKey(machineId, agent))` so markdown links, file paths and localhost URLs open File/Web like chat. |
| `.crow` sheet action section | `CalloutSheet` | padding 10 0; top border 1 rgba(255,255,255,0.07); `.cl` font 12 regular, line-height 16, `rd.faint`. Open decision: `Your answer` + `DecisionBlock` (its 11/8 top margins supply the measured 11 px/8 px gaps after the mock's collapsed 6 px cl margin). |
| Closed decision answer | `CalloutSheet` | `.cl` `Your answer`; done options list margin-top 6, gap 6, same `.opt` box (padding 10 12, radius 10, border 1.5, bg 0.04), text `rd.muted` weight 500; chosen option keeps `.on` border `rd.needs` + rgba(240,132,154,0.14) and text `rd.text`; answer text `.ans` margin-top 10, font 15 weight 500 → `medium`, line-height 19, `rd.text`, only when answer is not one of the options. Closed without answer: `.cmsg` margin-top 2, 12.5 regular, line-height 17, `rd.dim`, `You closed this without an answer.` (crow height 40 measured). |
| Reply section | `CalloutSheet` | Present when not an open decision and agent exists: `.cl` margin-bottom 6 (`Reply to ${agent.title}`) + textarea margin-top 8 → measured 14 px gap; textarea min-height 70, radius 10, bg rgba(255,255,255,0.06), font 14 regular, padding 10 12, placeholder `Your reply goes to the agent's chat`; `Send reply` `.go` height 50, radius 12, bg #e9e7f3, colour #11121c, font 15.5 weight 600 → `semiBold`, margin-top 23 (measured gap; the mock's CSS says 18 but inline-block line box adds 5). Sends through `core.outbox.enqueue` with `About your note/decision #id "title": text`, then `markRead` when unread, then closes. Missing agent: crow with `.cmsg` `This agent's terminal is closed, so you can't reply.` Offline disables textarea/send at 0.5 opacity. |
| `.ghost` open chat | `CalloutSheet` | margin-top 8, height 42, radius 10, background rgba(255,255,255,0.06), font 14 weight 500 → `medium`, `rd.text`, text `Open the chat where this was posted`; present only when the agent's terminal exists; opens Agent route and closes sheet. |
| `.cr` callout row | `callouts.CalloutRow` | padding 11 12, margin-bottom 6, radius 10, background rgba(255,255,255,0.045); `.t` 14.5 weight 500 → `medium`, line-height 19, `rd.text`; `.cst` margin-top 3, 12.5, line-height 17, weight 600 → `semiBold` or done 500 → `medium`, colours needs/read/faint, 2-line clamp, labels `Open decision` / `Answered “…”` / `Closed without an answer` / `Unread note` / `Note, read`; `.meta` margin-top 2, 12.5 regular, line-height 17, `rd.faint`, `${agent.title or address} · ${calloutAge}`. |
| Offline machine | `DecisionCard` / `DecisionBlock` / `CalloutSheet` | Keeps last callout list with `online: false`. Decision options, textarea, Answer/Other/Close/Send/Cancel and reply controls disabled with opacity 0.5; an offline line `${machineName} is offline` shows in the meta style in the decision card and sheet; no callout action queue (per t94). |
| Agent gone | `useAgents.lookupAgent`, `DecisionCard`, `CalloutRow`, `CalloutSheet` | Absent terminal: title = `callout.agent`; decision card uses plain `.card.qa.co` with no band and no logo; CalloutRow omits the space mark; sheet omits logo/ghost and shows the closed-terminal reply line; meta omits space name. |
| Link styling / handling | `RichText.tsx`, `HomeCards.WaitingCard`, `CalloutRow`, `DecisionCard`, `CalloutSheet` | Chat parser (`parseInline`/`parseMarkdown`), `classifyLink` via `useLinks(terminalKey(machineId, callout.agent))`. No link colour in mock, so links are underlined in the surrounding text colour. Titles, decision lead line, full body and waiting-card question are linked; failed feature message shown as a 12.5/17 line in `rd.needs` (chat's link error wording). |

## Checks

- `cd extras/mobile && npm run typecheck`: passes (no errors; the old Inbox
  AgentCard type error from the new `stalled` status was fixed by its owner
  while this work was in progress).
- `node --test src/core/test/callouts.test.ts src/core/test/inbox.test.ts
  src/core/test/core.test.ts src/core/test/machines.test.ts`: 11/11 pass.

## Left out / not matched exactly

- Stalled actions `Retry` and `Continue` are left out (no contract for them
  yet, per t94); the row shows `Errored · age` and a `Look` button, and both
  the row and button open the Agent route.
- Waiting card has no `$ command` line because `InboxCard` has no command
  field; the question comes from `card.message`.
- Mock has no offline styling or copy: used existing app wording
  `${machineName} is offline` in the mock meta text style and 0.5 opacity on
  disabled controls.
- Mock has no link styling: links are underlined in the surrounding colour.
- Mock reply `Send reply` inline-block measured gap is 23 px (CSS margin-top
  18 + line box); used the measured 23 px so the button lands where measured.
- Callout sheet content is frozen at open, matching the mock where cSheet is
  rendered before an unread note is marked read; the list behind updates from
  the store. A note opened offline is marked read when the machine comes back
  while the sheet is open.
- Mock's chrome has no keyboard lift; added the existing app's keyboard-lift
  behaviour so reply/answer fields stay above the keyboard.
- Fractional CSS borders 1.5 px/1.8 px are written as 1.5/1.8 dp; headless
  Chrome at DPR 1 reports 1 px for both.
- Active orb glow and the mock's box-shadow rings are drawn with native
  border/Android elevation/shadow (no CSS box-shadow or blur in RN).
- Not run: Metro/emulator/device; user tests the UI on the phone.

# Build: Kanban (rd-kanban)

The phone Kanban page is rebuilt in `extras/mobile/src/screens/kanban/` against
`features/phone-redesign/design/phone-ui-r29.html` (pages 2 and the search phone,
phone 2). Every CSS px below is a dp in the app. Values were measured with
`features/phone-redesign/tools/measure.py --page 2` (and `--phone 2` for search).

## Value table

| Mock element | Component | Values taken from the mock |
| --- | --- | --- |
| `[data-kpage]` page | `KanbanScreen` | full page flex column, padding top 34, bottom 0; no big title; transparent over Aurora |
| `.khd` header | `KanbanScreen` | padding 0 14, gap 8, align center, space-between; height 46 (chip / 46 buttons) |
| `.kchip` board chip | `KanbanScreen` | height 46, padding 0 10 0 7, radius 12, gap 9, background `rgba(17,18,30,.96)`; flex 0 1 auto, min width 0 |
| `.kid` board key | `KanbanScreen` | 32 x 32, radius 8, background `rgba(255,255,255,.1)`; Geist 12 / 16, weight 700 -> SemiBold, colour `#f1eff8` |
| `.kn` board name | `KanbanScreen` | Geist 15 / 19, SemiBold, colour `#f1eff8`, single line ellipsis |
| `.kchip svg` chevron | `KanbanScreen` | Svg 16 x 16, viewBox 24, path `M6 9l6 6 6-6`, stroke `#a3a1b8` width 2 |
| `.ksbtn` search button | `KanbanScreen` | 46 x 46, radius 12, background `rgba(17,18,30,.96)`; search glyph 19 x 19, circle (11,11) r 6.5, path `M16 16l4 4`, stroke `#f1eff8` width 2, round caps/joins |
| board menu `.kmenu` | `BoardMenu` | absolute top 86, left 14, width 280, radius 14, background `#1b1c2b`, padding 4 6 8, elevation 20 / shadow `0 20 44 rgba(0,0,0,.6)`; z-index 9 |
| `.kmenu .mh` machine heading | `BoardMenu` | row, gap 7, padding 10 8 6, Geist 12 / 16 SemiBold, colour `#8a889f`; laptop/desk icon 15 x 15, stroke `#8a889f` width 2 round; machine kind from real environment platform (darwin -> laptop) |
| `.kmenu .mrow` board row | `BoardMenu` | width 100%, row, gap 10, padding 7 8 (bottom 8 for the two-line row), radius 9; active background `rgba(255,255,255,.07)` |
| `.mrow .kid` | `BoardMenu` | 32 x 32, radius 8, background `rgba(255,255,255,.1)`; Geist 12 / 16 SemiBold `#f1eff8` |
| `.mrow .tx b` / `span` | `BoardMenu` | name Geist 14.5 / 19 SemiBold `#f1eff8`; count Geist 12 / 16 regular `#8a889f`, margin-top 4; words `1 card` / `N cards` |
| `.mrow svg` tick | `BoardMenu` | 15 x 15, path `M5 12.5l4.5 4.5L19 7.5`, stroke `#f1eff8` width 2 round caps/joins |
| `.kmenu .na` | `BoardMenu` | padding 0 8 6, Geist 12.5 / 17 regular, colour `#8a889f` (real state lines `Offline` / `No boards`; the mock's placeholder words are not product copy) |
| `.ktabs` / `.tabs` | `Lanes` | padding 10 14 8; row, no top margin; total height 74 |
| `.ktab` | `Lanes` | flex 1, padding 6 2 9, bottom border 2; inactive colour `#a3a1b8` with border `rgba(255,255,255,.06)`; active colour `#f1eff8` with border in the column colour |
| `.ktab .nm` / `i` | `Lanes` | row gap 7, Geist 15 / 19 SemiBold; dot 9 x 9 radius 5 in column colour |
| `.ktab .ct` | `Lanes` | padding-left 16, margin-top 3, Geist 12.5 / 17 regular, colour `#8a889f`; `1 card` / `N cards` |
| `.kcols` columns pager | `Lanes` | flex 1, horizontal, padding top 6, horizontal 14, gap 14; snapping interval = column width + 14; starts at In progress like the mock; tab tap scrolls to the column |
| `.kcol` column | `Lanes` | width screen - 58 (= 332 on the mock's 390), vertical scroll, content bottom padding 110, card gap 8 |
| `.kcol .empty` | `Lanes` | padding 14 16, radius 12, background `rgba(17,18,30,.96)`; Geist 14 / 18 regular `#a3a1b8`; text `No cards here.` |
| `.kempty` (empty board) | `KanbanScreen` | margin 18 14, padding 14 16, radius 14, background `rgba(17,18,30,.96)`; Geist 14 / 18 `#a3a1b8`; text `No cards on this board yet.` |
| `.k2` card | `CardTile` | padding 13 15, radius 12, background `rgba(17,18,30,.96)`, gap 8 between cards, no border |
| `.k2 .t` title | `CardTile` | Geist 15 / 20 Medium, colour `#f1eff8`, wraps |
| `.k2 .m` meta | `CardTile` | margin-top 4, Geist 12.5 / 17 regular, colour `#8a889f`; 7 x 7 radius 4 column-colour dot with 7 right margin; `${id} · Priority`; urgent = SemiBold `#f1eff8`, others inherit faint regular |
| `.k2 .ag` agent | `CardTile` | margin-top 6, row gap 7; 8 x 8 status dot; Geist 12.5 / 17 regular `#c9c7da`, ellipsis; title from the real terminal; hidden in Done columns |
| `.k2 .w` waiting | `CardTile` | margin-top 5, row gap 6; clock icon 14 x 14 circle r 8 + `M12 8v4l3 2` stroke `#a3a1b8` width 2; Geist 12.5 / 17 `#a3a1b8`; `Waiting on ID, ID` |
| `.sover` search overlay | `SearchOverlay` | absolute fill, z-index 20, background `#0d0e18`, padding top 34; circular clip grows from the search icon centre, radius 0 -> 150% over 420 ms `cubic-bezier(.3,.7,.2,1)`; pointer events only while open |
| `.shd` search header | `SearchOverlay` | row, gap 10, padding 0 14, height 46; opens from `translateY(-8)`, opacity 0 over 300 ms / 250 ms after 120 ms delay, CSS ease |
| `.sfield` / `svg` / `input` | `SearchOverlay` | field flex 1, height 46, padding 0 13, radius 12, background `#1b1c2b`, gap 9; glyph 18 x 18 stroke `#a3a1b8` width 2; input Geist 15.5 / 21 Medium `#f1eff8`, placeholder `#8a889f`, placeholder `Search cards`, autoComplete off; focus after 260 ms |
| `.sx` Cancel | `SearchOverlay` | padding 0 2, Geist 15 / 19 Medium `#f1eff8`; text `Cancel` |
| `.sres` results | `SearchOverlay` | flex 1 vertical scroll, content padding 6 14 40 |
| `.sgh` group heading | `SearchOverlay` | margin 18 2 10, row gap 8, Geist 15 / 19 SemiBold `#f1eff8`; dot 9 x 9 radius 5 column colour; groups in board column order, empty groups left out |
| search result cards | `SearchOverlay` / `CardTile` | same `.k2` card; gap 8; title/card number/agent title match as `kmatch` (case-insensitive, trimmed); Done cards hide the agent row |
| `.shint` hint | `SearchOverlay` | margin 22 4, Geist 14 / 20 regular `#a3a1b8`; `Search <board> by title, card number or agent.` / `No cards match “<q>”.` (curly quotes) |
| `.nsheet` card sheet | `CardSheet` | absolute fill z-index 25, dim `rgba(6,7,12,.6)` fades 250 ms CSS ease; sheet slides from below over 420 ms `cubic-bezier(.34,1.3,.5,1)` |
| `.nsheet .sh` sheet | `CardSheet` | max height 86% screen, background `#12131f`, top border 1 `rgba(255,255,255,.08)`, top radius 20, content padding 10 18 26; vertical scroll |
| `.grab` | `CardSheet` | 40 x 5, radius 3, background `rgba(255,255,255,.2)`, centred, margin-bottom 12 |
| `.cdh` card id / board | `CardSheet` | Geist 12.5 / 17 regular `#8a889f`; `${id} · ${board name}` |
| `h3.ct` title | `CardSheet` | margin 4 0 6, Geist 20 / 26 SemiBold `#f1eff8` |
| `.crow` / `.cl` | `CardSheet` | padding 10 0, top border 1 `rgba(255,255,255,.07)`; label Geist 12 / 16 regular `#8a889f`, margin-bottom 6 |
| `.seg` / `.seg button` | `CardSheet` | wrap row gap 6; button height 36, padding 0 13, radius 9, border 1.5 transparent, background `rgba(255,255,255,.06)`; active border `rgba(255,255,255,.55)`, background `rgba(255,255,255,.10)`; text Geist 13.5 / 17 Medium `#f1eff8`; Column and Priority rows use the real board columns / four priorities |
| `.cag` agent row | `CardSheet` | row gap 9, align start; dot margin-top 6; title Geist 14 / 19 regular `#f1eff8`; `.cmsg` margin-top 2, Geist 12.5 / 17 `#a3a1b8`; `Not assigned` when no agent |
| `.held` / `.chip` | `CardSheet` | wrap row gap 5; chip padding 4 8, radius 7, background `rgba(255,255,255,.08)`; Geist 12 / 16 SemiBold `#c9c7da`; Waiting on / Holds up from real needs links; chips open that card sheet |
| `.clamp` description / latest note | `CardSheet` | Geist 13.5 / 19 regular `#c9c7da`, max 5 lines; Latest note label `Note` / `Latest of N notes`; `.cnote` margin-bottom 4, Geist 12.5 / 17 `#a3a1b8`, author SemiBold `#c9c7da`, ` · HH:mm` |
| `.go` Open agent / Open card | `CardSheet` | height 50, radius 12, margin-top 18 for the first button; Open agent background `#e9e7f3`, text Geist 15.5 / 20 SemiBold `#11121c`; Open card background `rgba(255,255,255,.07)`, text `#f1eff8`, 8 margin-top under Open agent |

## Additions t94 asked for (not in the mock)

- Header more button: 46 x 46 square, radius 12, background `rgba(17,18,30,.96)`, 8 dp right of the board chip; uses the app's existing `dots` icon at 20, colour `#f1eff8`.
- Its menu: same menu box as the board menu (top 86, left 14, width 280, radius 14, `#1b1c2b`, padding 4 6 8, elevation 20), `.mrow` rows with no machine heading and no count line: `Columns`, `Archived cards`, `Boards` (ProjectSheet does more than switch: create, rename, folder, archive, delete, columns, archived). Rows need the board and an online machine.
- Card sheet `Open card` button navigates to `CardScreen` (editing, notes, links, archive, delete stay there), faint `rgba(255,255,255,.07)` background, `#f1eff8` text, 8 dp under `Open <agent>` or alone with the first-button 18 margin when there is no agent.
- The board menu stays exactly as the mock (machines, their boards, tick on the current one).

## Real data mapping

- `useBoardData` reads `useKanban().boards` (every machine whose bridge has kanban), lists boards on every online machine, and sends every call through `kanban.requestOn(machineId, ...)`. `useCardData` and Card routes also carry the machine id (`environment`), so cards opened from another machine load and act on that machine. Offline machines keep their last boards; their menu says `Offline`; loading/error/offline states of the board keep the app's existing states.
- Column colours follow the mock's keys: a Done column is `#e9e7f3`, the first open column `#9aa3ba`, further open columns `#72d0c2`. Column names, counts (unarchived cards) and Done flags are the real server data.
- Cards within a column and search group are ordered by real priority (urgent, high, normal, low, none last), matching the mock's `byPri`.
- Agent text uses the real terminal title (falling back to name/address), message and status; terminal statuses map to the mock's dot colours: blocked -> needs `#f0849a`, error -> stalled `#e8b06a`, done -> read `#86aaf0`, working -> running `#72d0c2` ring 1.8, anything else -> idle `#7d7b93` ring 1.5 at 0.6 opacity.
- `Waiting on` is the model's unfinished needs for the card; `Holds up` is the unfinished cards whose needs include it. Description and latest note are fetched with `getCard` on the card's machine; note time is local `HH:mm`.
- Search matching is title, card number and agent title exactly as `kmatch` (trimmed, case-insensitive). Pulling right from the first column calls `useShell().goTo(1)`.

## Checks run

- `cd extras/mobile && npm run typecheck`: no errors in `src/screens/kanban/`. Remaining errors are in other delegates' files (`src/app/navigation.tsx` missing `../screens/home`, `src/screens/callouts/`, `src/screens/environments/`, `src/screens/inbox/`).
- `node --test src/screens/kanban/test/*.test.ts`: 29 passed (including new tests for priority order, matching, waiting/holds-up, column colours, counts, machine kind and clock time).
- Not verified on a device (no emulator/browser/Metro per brief). Device note for integration: overlays call `useCountOverlay`; the current shell `Dock` does not subscribe to `useOverlayOpen`, so it will need to hide under overlays for the mock's z-order on the phone.

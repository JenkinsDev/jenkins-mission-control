# Build notes: shell (delegate rd-shell)

Values measured from `features/phone-redesign/design/phone-ui-r29.html` with
`tools/measure.py` and read from the mock's CSS (round 17 and later overrides
win). One CSS px is one dp.

## Shell and pages

| Mock element | Component | Values |
|---|---|---|
| `.pages` | `src/app/navigation.tsx` `TabsScreen` | full screen (390×800), horizontal, page snap; three pages: Home, Environments, Kanban; pages all mounted; fixed while the background stays |
| `.page` | `TabsScreen` page `View` | width = window width, height 100%, overflow hidden |
| `.page .over` | owned by each screen (Home, Environments, Kanban) | mock padding 30 top / 110 bottom (Kanban 34 top); shell supplies `TabBarHeightProvider` 94 so legacy `usePageInsets` gives the same 110 bottom |
| shell API | `src/app/shell.ts` | `PageIndex = 0 \| 1 \| 2`, `page: SharedValue<number>`, `homeScrollY: SharedValue<number>`, `goTo`, `openPlus`, `ShellContext`, `useShell` |
| tabs compatibility | `src/app/tabs-store.ts` | `inbox` → Home (0), `spaces`/`usage` → Environments (1), `kanban` → Kanban (2), `new` / `openNewAgent` → + sheet New agent; swipes write the matching tab back |
| Android back | `TabsScreen` | Home (page 0) returns false (leaves app); other pages `goTo(0)`; open + sheet is handled by the sheet first |
| root background | `TabsScreen` | `#0b0c14` (`rd.phone`) |

## Dock (`src/ui/Dock.tsx`)

| Mock element | Values |
|---|---|
| `.dock` | absolute left 0 right 0 bottom 16, z-index 6, row, centre, gap 10, pointer events box-none |
| `.pager` | height 46, padding 4, border 1 solid `rgba(255,255,255,0.08)`, radius 14, background `rd.card` = `rgba(17,18,30,0.96)` (backdrop blur omitted), inner row height 36 |
| `.pager .hl` | position absolute (inner box), height 36, radius 10, `#e9e7f3`; left and width interpolated from page fraction `f`: `i = min(1, floor(f))`, `t = f - i`, `left = a.x + (b.x-a.x)*t`, `width = a.w + (b.w-a.w)*t` (mock `place()`) |
| `.pager button` | height 36, padding 0 14, font Geist Medium (500) 13.5 / line-height 18; active colour `#11121c`, inactive `rd.dim` `#a3a1b8`; active switches at `Math.round(f)`, colour transition 200 ms |
| `.plus` | 46×46, radius 14, `#e9e7f3`, icon colour `#11121c`; press scale 0.9 over 300 ms with `curves.spring` |
| `.plus svg` | 22×22, viewBox 24, path `M12 5v14M5 12h14`, stroke-width 2.4, round cap, no fill |
| measured boxes (390 wide) | pager x 34.3 y 738 w 265.3 h 46; buttons Home 64.9, Environments 114.5, Kanban 75.9; plus x 309.7 y 738 w 46 h 46; icon 22×22 at +11 |

## + sheet (`src/screens/plus/`)

| Mock element | Values |
|---|---|
| `.nsheet` overlay | absolute full screen, z-index 25, `rgba(6,7,12,0.6)`, opacity 0→1 over 250 ms (CSS `ease`, lowest fade in mock); tap backdrop closes |
| `.nsheet .sh` | absolute left/right/bottom 0, max-height 86% of screen (688 at 800), radius 20 top corners, background `#12131f`, border-top 1 solid `rgba(255,255,255,0.08)`, padding 10 top / 18 sides / 26 bottom; translateY 100%→0 over 420 ms with `curves.spring` |
| `.grab` | 40×5, radius 3, `rgba(255,255,255,0.2)`, centred, margin-bottom 12 |
| `h3` | 20 SemiBold, line-height 26, `rd.text` `#f1eff8`; margin-bottom 10 (collapses with the rows' 8 in the chooser, so the first row sits 10 below the title) |
| `.ch` chooser rows | width 100% (354), padding 14, margin-top 8, gap 14, radius 12, background `rgba(255,255,255,0.05)`, row, align centre; heights 87 (New agent), 111 (New space), 72 (New card) |
| `.ch .ico` | 42×42, radius 10, `rgba(255,255,255,0.08)`, margin-top 2 (from the mock's `.nsheet .ch span` cascade); SVG 20×20, stroke 2, round caps/joins, `#f1eff8`; paths: agent `M5 7l5 5-5 5M12 18h7`, space rect 4,4,16,16 rx4 + `M12 9v6M9 12h6`, card rect 4,5,16,14 rx3 + `M8 10h8M8 14h5` |
| `.ch b` | 15.5 SemiBold, line-height 21, `#f1eff8`; `New space` has the `Planned` tag under it in the chooser |
| `.ch span` description | 13 Regular, line-height 18, `#a3a1b8`, margin-top 2; exact mock strings ("Pick a machine and a space, the agent and model, and its first message.", "Creating and removing spaces is planned. Its form is settled when that work is planned.", "Add a card to a kanban board.") |
| `.newtag` in chooser | measured 13 SemiBold (overridden weight 600), line-height 18, `#a3a1b8`, background `rgba(134,170,240,0.16)` (`#86aaf0` at 16%), padding 2/6, radius 5, margin-top 2 / margin-left 6, block width 264, height 22 |
| `New space` form | Back button 13.5 Medium, line-height 18, `#a3a1b8`, padding-bottom 6, height 24; title `New space` + `Planned`: 20 SemiBold line-height 26 plus tag 11 SemiBold line-height 14, `#86aaf0` on `rgba(134,170,240,0.16)`, padding 2/6, radius 5, margin-left 6 (+ the mock's 4.7px space = 10.7), bottom sits 1 above the title row's bottom; note 12.5 Regular line-height 17 `#8a889f`, margin-top 6 collapsed to the title's 10 (3 lines, height 51); `.go` button full width (354), height 50, margin-top 18, radius 12, `#e9e7f3`, text 15.5 SemiBold `#11121c` |
| chooser sheet box | y 424 h 376 at 390×800; space form y 565 h 235 |
| New agent | per brief reuses `src/screens/new` (`NewScreen`, with `newKey`/`newParams`) shown full screen above the shell |
| New card | per brief reuses `src/screens/kanban/NewCardSheet.tsx` as it is (imported, not moved), fed by `useBoardData` |

## Aurora (`src/ui/Aurora.tsx`)

| Mock element | Values |
|---|---|
| canvas | full screen, z-index 0; Skia `Canvas` + `Fill` + `Shader` with a SkSL `RuntimeEffect` |
| `FRAG` shader | same maths as r29: `h`, `n`, `fbm` (5 octaves, `p *= 2.02`, `a *= .5`), `grain`, `BASE (.043,.047,.078)`, `p = uv*vec2(res.x/res.y,1)*2.2`, `p.y -= scroll*1.4`, `p.x += scroll*.3`, `sp = .05+.1*energy`, `q`, `f`, mixes, `col *= (.55+.6*f)*(1-.55*scroll)`, pulse, bottom mix, grain `*.03` |
| coordinates | mock `gl_FragCoord` is bottom-up and physical pixels; Skia `fragCoord` is dp/top-down, so y is flipped (`res.y - y*DPR`) and x/y multiplied by `DPR = min(2, PixelRatio)`; `res` uniform is width*DPR × height*DPR |
| uniforms | `t` seconds from first frame; `res`; `c1` `#6f95ec` (0.43529, 0.58431, 0.92549); `c2` `#a8465e` (0.65882, 0.27451, 0.36863); `c3` = c1 × 0.45; `energy` 1; `pulse` 0 (mock starts with `setState('needs','#6f95ec')` then resets `pulseT`); `scroll` smoothed toward `min(1, homeScrollY/400)` with `1 - exp(-dt*6)`, `dt` capped at .05 s |
| `.pscrim` | absolute top 0 left 0 right 0, height 120 (120 in vB), z-index 2, pointer events none; `linear-gradient(#0b0c14 84px, rgba(11,12,20,0))` (stops 0, 0.7, 1); opacity `ease(min(1, max(0, homeScrollY/110)))` with `ease(t)=t*t*(3-2*t)` when `Math.round(page) === 0`, else 0 |
| `.botfade` | absolute left 0 right 0 bottom 0, height 110, z-index 5, pointer events none; `linear-gradient(rgba(11,12,20,0), #0b0c14 60%)` (stops 0, 0.6, 1) |

## Checks

- `cd extras/mobile && npm run typecheck`: no errors in shell files; the only error left in them is the missing `src/screens/home` module from the home delegate (and errors in other delegates' files).
- No test files sit next to the shell files.
- Not verified on a device: Skia rendering on Android, sheet animations, and the dock swipe highlight on touch.

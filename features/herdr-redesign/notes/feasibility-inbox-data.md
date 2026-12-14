# Inbox card data feasibility

Checked 2026-12-14 against `~/.config/herdr-app/` (`herdr.d.ts`, `AGENTS.md`,
shipped mods `agents`, `sheet-side`, `peek`) and live `hc ls --json`, `hc ls --all`,
`hc get t7|t2|t9|t1|t1q`, `hc read` on t7, t2, t9, t1q (t1q is a pane-less
subagent of t7). No blocked terminal was live, so blocked screen text is UNKNOWN.

## Verdicts

| Card data | Verdict | Source |
|---|---|---|
| Status, lead agent | WORKS | `agents()` -> `AgentInfo.status: Status` (`herdr.d.ts:190`, `Status` :104) |
| Status, sub-agent | WORKS WITH CHANGES | `terminals()` `status` (`herdr.d.ts:263-265`); map `error`->`blocked`, `done`->`idle` (`mods/agents/main.js:54-60`) |
| Time since change, lead | WORKS | `AgentInfo.since` epoch ms, nullable (`herdr.d.ts:191-194`); `TabInfo.changed_at`, `working_since` (:128-131) |
| Time since change, sub-agent | WORKS WITH CHANGES | Not in `terminals()` docs. Use `hc(["get", addr, "--json"])` `status_ms`, or track locally (`mods/agents/main.js:88-112,135-136`) |
| Space and tab, lead | WORKS | `AgentInfo.space/space_name/tab/tab_index/tab_name` (`herdr.d.ts:183-187`); `spaces()` `SpaceInfo`/`TabInfo` (:109-160), `machine` (:145) |
| Space and tab, sub-agent | WORKS WITH CHANGES | No space/tab fields; nest under parent from `terminals()` `parent` (`mods/agents/main.js:173-184`) |
| Model/template | WORKS WITH CHANGES | `terminals()` `template` (`herdr.d.ts:263`), `AgentInfo.app` (:195-196), `Program` (:166-178). No model id; template null for leads launched directly |
| Parent / nesting | WORKS | `terminals()` `parent` (`herdr.d.ts:263-267`); live filter + tree in `mods/agents/main.js:173-184`, `mods/sheet-side/agents.js:262-268` |
| One-line "what it is doing now" | WORKS WITH CHANGES | No uniform field. `report.msg` when present, else `hc(["read",...])` trim. `AgentInfo.title` is session title, not action |
| Question text for blocked agent | WORKS WITH CHANGES (screen text only) | No structured field; status `blocked` (`herdr.d.ts:104`), read screen (`hc --skill` lines 251-252). Keep peek terminal as reply surface |
| Read pane-less terminal's last lines | WORKS | `hc(["read", "--lines", "N", addr])` (`herdr.d.ts:17`, `AGENTS.md:1453`); worked on t1q |

## Details

### Status and age
`agents()` lists only agents in panes (`herdr.d.ts:180-210`); pane-less
sub-agents come from `terminals()` (`herdr.d.ts:263-270`). Shipped
`mods/agents/main.js:54-60,65-71` says this and maps raw `error` to blocked,
`done` to idle, because a sub-agent reports to its parent. `done` becomes
`idle` when looked at, in Herdr or another client (`AGENTS.md:160-163`);
`AgentInfo.since` stays unchanged on that look (`herdr.d.ts:191-194`) and may
be null for older remote cores. Shipped mods ignore `since` and stamp status
changes into localStorage (`mods/agents/main.js:100-112`). Use `since` when
non-null, with local tracking as fallback. Observed: t2 changed `done` to
`idle` and `status_ms` moved; t7 had `status_ms` 1797275327958. `hc get --json`
returned `status_ms` for t1q, but `hc ls --json` has no such field, so its
presence on `terminals()` entries is UNKNOWN.

### Space, tab, machine
Lead agents carry `space`/`space_name`/`tab`/`tab_name`. Join `tab` to
`spaces().flatMap(s => s.tabs)` and the owning `SpaceInfo` for `machine`
(`mods/agents/main.js:287-293`). Remote addresses are `machine/address`
(`mods/agents/main.js:305-306`). Sub-agents have no space/tab of their own; put
them inside the parent's card as the mock does.

### Model and template
`hc templates` lists one template here: `deepseek-flash` (`opencode
--standalone`, model pinned in env). Live t1q had `template: "deepseek-flash"`,
`agent: "opencode"`; t7, t2, t9 had no template (started as `claude` / `codex`
directly) and `agent` was `claude-code` / `codex`. `AgentInfo.app` and
`Program.key/name/icon` give the harness. No model field exists in any
interface (`herdr.d.ts:166-207`). The mock's `claude`, `codex`,
`deepseek-flash` labels are `template ?? harness` labels, not model ids.
Exact models appear only in screen text (Codex footer `GPT-6.3-Astra low`,
OpenCode footer `Build · DeepSeek V4.1 Flash 1214 OpenCode Go`), not via API.

### What it is doing now
- `AgentInfo.title` (`herdr.d.ts:198-199`) is the terminal title the agent
  sets: t7 `Herdr app augmentation options`, t9 `Research-audit Astra 6.3
  findings`, t2 `Review Astra handoff notes | vega-omega`, t1q `OC | Herdr
  inbox data feasibility notes`. Session/task titles, good for card naming,
  not live activity. Shipped mods clean and use titles for labels
  (`mods/agents/main.js:28-51`).
- `terminals()` puts the OSC 7501 report in `report` (`herdr.d.ts:263-265`);
  status comes from OSC 7501 (`AGENTS.md:160`). d.ts does not spell out
  `report`'s shape; exact keys are UNKNOWN (log one entry to test). Same data
  in `hc get --json` `status`: t7 `{app:"claude-code", msg:"Building round
  15's card layout", state:"working"}`; t9 `{app:"claude-code",
  state:"working"}` (no msg on a later sample); t2 `{app:"codex",
  state:"idle"}`; t1q `{app:"opencode", state:"working", title:"Herdr inbox
  data feasibility notes"}`. Claude Code reported `msg` sometimes; Codex and
  OpenCode did not.
- `hc(["read", "--lines", N, addr])` (`herdr.d.ts:17`) gives plain text
  (`--json` gives `{complete, how, text}`) and works on pane-less t1q. While
  status is working/blocked/error, `--lines > 0` returns the screen only plus
  `[hc] only its screen: it is working; read again once it stops for its
  history` (`hc --skill` lines 74-77). Last lines are TUI chrome:
  - Claude Code t7: `⏺ Bash(...)`, `⎿ Running…`, `· Billowing… (2m 37s ↓
    8.6k tokens)`, token count, `❯` rule, footer `⏵⏵ auto mode on (shift+tab
    to cycle) · esc to interrupt`.
  - Claude Code t9: `⏺ ...`, `⎿ 119 passed`, `✶ Twisting… (4s ↓ 142 tokens ·
    thinking with medium effort)`, token count, `⏵⏵ auto mode on · 1 shell ·
    esc to interrupt`.
  - Codex t2: prose with `•` bullets, `Worked for 11s • 2:02 PM`, `› Ask
    Codex to do anything`, footer `GPT-6.3-Astra low · ~/Code/vega-omega ·
    Review Astra handoff notes`, `← for agents · ? for shortcuts`.
  - OpenCode t1q: `┃` box borders, right sidebar (title, Context tokens,
    MCP), footer `Build · DeepSeek V4.1 Flash 1214 OpenCode Go`,
    `esc interrupt ... ctrl+p commands ~/Code/...:main`.
  A one-liner needs per-harness parsing and will break with TUI changes. Prefer
  `report.msg`; else session title or a trimmed last line. `hc read` is async,
  not a subscription, and per terminal: cache on a timer or when peek opens.

`terminalRows(terminal, from, count)` (`herdr.d.ts:272-280`) returns cell rows
only for an attached terminal view and `null` without one; it does not
subscribe (:276). Pane-less sub-agents have no view until peeked or kept, so it
cannot feed card lines for them. Fine inside peek or a pane. UNKNOWN whether
`terminal.peek` attaches a view that lets `terminalRows` read a pane-less
sub-agent; log `terminalRows(addr, ...)` inside peek to test.

### Blocked question text
Status `blocked` is reliable (`herdr.d.ts:104,190`; `hc --skill` lines
244-252: blocked means a person is needed, read the screen). No `question`
field exists in `herdr.d.ts` or core JSON. A mod can show the question only by
reading screen text via `hc(["read", ...])` (or `terminalRows` with a view)
and parsing the prompt block. UNKNOWN: exact blocked screen text for Claude
Code and Codex (none live), and whether `report.msg` holds the question while
blocked. `PLAN.md`'s approach is the safe one: card shows "Needs you" plus at
most a trimmed line; Reply opens `terminal.peek` so the harness draws the
question. Do not rebuild the choice UI from `hc read`; its options and state
change with harness versions.

### Reading a terminal with no pane
`hc()` (`herdr.d.ts:17`) runs herdr-core; `AGENTS.md:1453` notes `hc read <t>`
gives a terminal's text. Verified: `hc read --lines 15 t1q` returned t1q's text
though t1q has no pane and its labels held only `where: "Herdr / 1"`. `hc read
--help` accepts `t7`, a name, or `machine/t7`, so the same call covers other
machines via `machine/address`. Caveats: plain text, per terminal async.

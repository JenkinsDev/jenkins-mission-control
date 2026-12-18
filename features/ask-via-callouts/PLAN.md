# Questions go through callouts

## Now
Built and working on this Mac: schema version 5, the ask hook in Claude,
Codex and Antigravity (tried live), the OpenCode template, the rules and the
Inbox check boxes (waiting on David's try, #110). Left: david-desktop pull
and restart (MC-52), phone check boxes (MC-54), naming `multiple` in the rule.

## Goal
Lead agents ask David questions with their harness's own question tool.
That question lives only in one terminal, the phone and the Inbox can't
answer it cleanly, and nothing records it. Our rules make this worse: the
callouts rule says "A question I'm waiting on is asked as a question", and
plan-and-grill says to use a question tool if the agent has one.

Every question a lead agent in Herdr asks should become a decision callout,
so David sees and answers all of them in one place.

## Approach
- **A PreToolUse hook in all four harnesses** catches the native question
  tool, posts each question as a decision callout from the tool's own input,
  then denies the call with a short reason: "Posted as decisions #12 and #13.
  End your turn; the answers will arrive as messages." The model doesn't
  retype anything, and it can't forget.
- **One shared script** turns each harness's question input into callouts.
  A thin piece per harness reads its stdin and writes its deny format.
  OpenCode is the exception: its question tool is switched off instead.
- **It only acts in Herdr.** It lets the question through when
  `HC_TERMINAL_ID` is unset or hc doesn't answer. A lead's question becomes
  decision callouts; it also lets the question through when the kanban
  server doesn't answer. A delegate's question is denied with the reason
  "Send this question to your lead with `hc send <parent> "..."` and wait for
  the answer", with the parent's address written in. The lead and delegate
  checks are the same as in `extras/claude-hooks/callouts-stop.mjs`.
- **Decisions get multi-select.** A new `multiple` flag on decisions, so a
  multi-select question carries over without loss. Free text needs nothing
  new: the Inbox already has a text field on every decision.
- **The rules stop pointing at native question tools.** `callouts.md`,
  `ask-first.md` and plan-and-grill say a lead in Herdr asks with a decision
  callout and ends its turn. This covers any harness where the hook can't
  fire.

### Per harness
Checked in a live smoke run, see [notes/harness-checks.md](notes/harness-checks.md).

| Harness | Question tool | How it's caught | Installed by |
|---|---|---|---|
| Claude Code | `AskUserQuestion` | `PreToolUse`, deny JSON | skillshare `hooks.entries` |
| Codex | `request_user_input` and `request_user_input_async`, Plan mode only, no multi-select | `PreToolUse`, same deny JSON | skillshare `hooks.entries`, then `skillshare hooks sync --trust` |
| Antigravity | `ask_question`, options are plain strings | `PreToolUse`, `{"decision":"deny"}` | to check: skillshare, else `install.sh` |
| OpenCode | `question` | no tool hook in 2.5; `permission.question: "deny"` removes the tool | the `deepseek-flash` hc template |

OpenCode can't be redirected, because no hook sees the call. With the tool
removed, the model asks in text, and the rules point it at callouts or at
its lead.

### On each interface
- **Desktop (Herdr).** An open decision with `multiple` shows its options
  as checkboxes and a Send button, with the text field kept. The answer is
  the chosen labels joined, sent into the agent's chat as today.
- **Phone.** Callouts aren't built on the phone yet. Multi-select goes into
  the phone callouts work in `features/mobile/TODO.md`, same names and order.

## Decisions
- **Redirect, not mirror** (callout #88). Mirroring keeps the native menu
  open beside the callout, so an answer in one place has to drive or close
  the other, and `hc send` refuses a blocked terminal. Redirecting has one
  place to answer.
- **All four harnesses** (callout #88). Rules alone don't hold up in Codex,
  OpenCode and Antigravity.
- **Multi-select now** (callout #89). Antigravity, OpenCode and Claude all
  have multi-select questions.
- **Delegates ask their lead** (callout #94). A native question would leave
  a delegate blocked until someone reads its screen. This matches the
  delegation rule, and OpenCode, which runs only as a delegate here, already
  has no question tool.
- **Screen-reading stays the phone's fallback.** `extras/bridge/src/hc/menu.mjs`
  already reads native menus, but it gives up when unsure and answers by
  pressing keys.

## Scope
In: the hook for four harnesses, `multiple` on decisions (contract, store,
REST, `post_callout`, desktop Inbox), the rule and skill edits, install.

Out: phone callouts UI (tracked in features/mobile/TODO.md), permission
prompts (they stay native).

## Cards
MC-48, MC-49, MC-50, MC-51, MC-52, MC-53, MC-54, MC-55

## Docs
- `docs/setup/overview.md`: the hooks section
- `docs/setup/skillshare.md`: hooks for more than Claude, Codex trust
- `docs/setup/kanban.md`: `multiple` on decisions
- `docs/contracts/kanban.md`: `multiple`, schema version 5

## Status
IN PROGRESS

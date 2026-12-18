# 2026-12-18 Questions go through callouts

In Herdr, a lead agent's questions reach the user as decision callouts, and
a delegate's questions go to its lead. How it works today is in
[setup/overview.md](../setup/overview.md#hooks), and `multiple` on decisions is
in [contracts/kanban.md](../contracts/kanban.md). This page keeps the reasons
and what each harness turned out to do.

## Decisions
- **Redirect, not mirror.** A PreToolUse hook posts the native question as
  callouts and denies the call. Mirroring would leave the native menu open
  beside the callout, so an answer in one place would have to drive or
  close the other, and `hc send` refuses a blocked terminal. Redirecting
  leaves one place to answer.
- **All four harnesses.** The rules alone didn't stop agents using their
  own question tools, so each harness gets the hook or its nearest
  equivalent.
- **Delegates ask their lead.** A native question leaves a delegate blocked
  until someone reads its screen. The hook tells it to use `hc send`
  instead, which matches the delegation rule.
- **Multi-select on decisions.** Claude, Antigravity and OpenCode can ask
  multi-select questions, so decisions got `multiple` and both views got
  check boxes. Without it, a converted question would lose its meaning.
- **Screen reading stays the phone's fallback.** The bridge's
  `extras/bridge/src/hc/menu.mjs` reads native menus for every harness, but
  it gives up when unsure and answers by pressing keys.

## What each harness does
Checked in live sessions on 2026-12-18.

| Harness | Question tool and input | Catching it |
|---|---|---|
| Claude Code 2.1 | `AskUserQuestion`: `questions[{question, header, options[{label, description}], multiSelect}]` | PreToolUse; a deny shows the model `PreToolUse:AskUserQuestion hook error: <reason>` |
| Codex 0.178 | `request_user_input`: `questions[{id, header, question, options[{label, description}]}]`, and `request_user_input_async`: `questions[{title, options[string]}]`. No multi-select. | PreToolUse. Matchers are anchored, so both names are listed. Hooks run only once trusted. |
| Antigravity 1.6 | `ask_question`: `questions[{question, options[string], is_multi_select}]` | PreToolUse in `~/.gemini/config/hooks.json`; deny is exit 0 with `{"decision":"deny"}`, and anything else lets the call through |
| OpenCode 2.5 | `question` | No tool hook: `tool.execute.before` is gone and the v2 plugin API has none. `permission.question: "deny"` removes the tool, set in the `deepseek-flash` template. |

Codex offers its question tools only in Plan mode; in Default mode it asks
in the chat, which no hook can see. The feature that would allow them in
Default mode, `default_mode_request_user_input`, was still marked as under
development.

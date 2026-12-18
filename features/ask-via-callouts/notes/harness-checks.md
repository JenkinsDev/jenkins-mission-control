# Harness checks

Smoke run on 2026-12-18 in a scratch folder with project-level hooks. Each
harness was started through hc with a prompt to ask two questions (one
single choice, one multi-select). A logging hook recorded the input and
denied the call with a marker reason.

| Harness | Version | Hook fired | `HC_TERMINAL_ID` in hook | Deny reached the model |
|---|---|---|---|---|
| Claude Code | 2.1.352 | yes, `AskUserQuestion` | yes | yes |
| Codex | 0.178.0 | yes, `request_user_input` | yes | yes |
| Antigravity | 1.6.0 | yes, `ask_question` | yes | yes |
| OpenCode | 2.5.1 | no tool hook exists | not tested | not applicable |

## Claude Code
- Project hook in `.claude/settings.json`, matcher `AskUserQuestion`.
- `tool_input`: `{questions: [{question, header, options: [{label, description}], multiSelect}]}`.
- Deny with `hookSpecificOutput.permissionDecision: "deny"`. The model sees
  `PreToolUse:AskUserQuestion hook error: <reason>` and stops as told.
- A new folder with hooks asks for trust first.

## Codex
- Project hook in `.codex/hooks.json` (`{"hooks": {"PreToolUse": [...]}}`).
  Run with `--dangerously-bypass-hook-trust` for the smoke run; for real
  use the hook is trusted once (`skillshare hooks sync --trust`).
- **`request_user_input` is off outside Plan mode.** The feature
  `default_mode_request_user_input` is "under development" and false, so
  in Default mode Codex has no question tool and asks in the chat. The
  smoke run turned it on with `-c features.default_mode_request_user_input=true`.
- `tool_input`: `{questions: [{id, header, question, options: [{label, description}]}]}`.
  **No multi-select.** The model said so itself.
- Deny with the same JSON as Claude. The model sees `Tool call blocked by
  PreToolUse hook: <reason>`.
- Codex called the tool from its code mode ("Script error"), and the hook
  still fired with `tool_name: request_user_input`.
- **Codex also has `request_user_input_async`** (found in the live try,
  2026-12-18). It returns `{"accepted":true}` at once and queues the
  question. Its input is `{questions: [{title, options: ["Red", "Blue"]}]}`.
  Codex matchers are anchored, so the matcher names both tools:
  `request_user_input|request_user_input_async`.

## Live try (MC-55), 2026-12-18
With the installed hook, on this Mac: Claude, Antigravity and Codex leads
each posted one decision callout and ended the turn; the answer sent the
way the Inbox sends it reached each one. A Claude delegate was told to ask
its lead and did, with `hc send`.

## Antigravity
- Workspace hook in `.agents/hooks.json`, keyed by hook name. Global:
  `~/.gemini/config/hooks.json`.
- stdin: `toolCall {id, name: "ask_question", args}`, `conversationId`, `cwd`.
- `args`: `{questions: [{question, options: ["Red", "Blue"], is_multi_select}]}`.
  Options are plain strings, with no header or description.
- Deny with exit 0 and `{"decision":"deny","reason":...}`. The model sees
  `tool call denied by pre-tool hook: <reason>`.
- Its screen names the tool `AskQuestion`; the hook gets `ask_question`.
- A new folder asks for trust first.

## OpenCode 2.5.1
- **`tool.execute.before` is gone.** The binary has no such string. A v1
  plugin file is found and rejected: "Plugin must export a default definition
  with an id and an effect or setup function." The v2 plugin API
  (`@opencode-ai/plugin` 1.19.6, `dist/v2`) has hooks for agent, aisdk,
  catalog, command, integration, reference and skill, and none for tools.
- **`permission: {"question": "deny"}` removes the tool.** With it in
  `OPENCODE_CONFIG_CONTENT`, the model reported it had no question tool and
  listed `kanban.post_callout` among its tools.
- Question args were not captured, because no hook can see them.
- OpenCode runs here only as the `deepseek-flash` delegate template.

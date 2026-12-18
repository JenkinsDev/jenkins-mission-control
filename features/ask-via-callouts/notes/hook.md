# Spec: the ask hook (MC-50)

A spec for one card. Delete it once MC-50 and MC-51 are done and reviewed.

## Files
- `extras/agent-hooks/ask-callouts.mjs`: the hook. A new folder, because it
  serves three harnesses. `extras/claude-hooks/` stays as it is.
- `extras/agent-hooks/test/ask-callouts.test.mjs`: `node --test`.

Follow `extras/claude-hooks/callouts-stop.mjs` for style: plain ESM, Node
built-ins only, pure functions exported for tests, `main()` run only when
invoked directly, `CALLOUTS_HOOK_LOG` tracing, always exit 0.

## Invocation
`node ask-callouts.mjs <harness>` with `harness` one of `claude`, `codex`,
`antigravity`. The hook's JSON arrives on stdin. Matchers in each harness
config limit it to the question tool, but the script checks the tool name
anyway and allows anything else.

## Input per harness
Seen in a live run, see [harness-checks.md](harness-checks.md).

| Harness | Tool name | Questions at | Each question |
|---|---|---|---|
| claude | `tool_name: "AskUserQuestion"` | `tool_input.questions` | `{question, header, options: [{label, description}], multiSelect}` |
| codex | `tool_name: "request_user_input"` | `tool_input.questions` | `{id, header, question, options: [{label, description}]}`, no multi-select |
| antigravity | `toolCall.name: "ask_question"` | `toolCall.args.questions` | `{question, options: [string], is_multi_select}` |

`parseQuestions(harness, input)` returns `null` when it isn't the question
tool, or a list of `{question, header, options: [{label, description}], multiple}`.
Missing or odd fields become empty values; it never throws.

## Decision
`decide({ terminal, parent, questions })`, pure:
1. `questions` null or empty: allow.
2. No `terminal` (`HC_TERMINAL_ID` unset): allow.
3. `parent` is `undefined` (hc failed): allow.
4. `parent` is a string (a delegate): deny with
   `Don't use a question tool here. Send your questions to your lead with hc send <parent> "<questions>" and wait; the answer will arrive as a message.`
5. `parent` is null (a lead): post the callouts (below).

`hc get <terminal> --json` gives `parent`. Timeout 2 s, as in
`callouts-stop.mjs`.

## Callouts for a lead
One decision per question, posted with `POST /callouts` to
`http://127.0.0.1:${MC_KANBAN_PORT || 4317}` with
`{kind: "decision", agent: terminal, title, body, options?, multiple?}`.
Limits are in `docs/contracts/kanban.md`.

`toCallout(question)`, pure:
- **title**: the question with line breaks collapsed to spaces. Over 200
  characters: cut at 199 and add `…`, and put the whole question at the top
  of the body.
- **options**: the labels, when there are 2 to 6, each 1 to 160 characters
  after trimming, with no line breaks and no duplicates ignoring case.
  Otherwise no options. The choices then go in the body as a list, and the
  user answers in text.
- **multiple**: `true` only when the question allows several and options
  are kept.
- **body**: one line per option whose description says more than its
  label: `- **<label>**: <description>`. Empty when there's nothing to add.

Post in order. Each request times out after 2 s.
- The first post fails: allow, so the native question still reaches the
  user.
- A later post fails: deny, naming the ones posted and telling the agent to
  post the rest with `post_callout`.
- All posted: deny with
  `Your questions went to the user's Inbox as decisions #12 and #13. End your turn now. Each answer will arrive as a message.`
  (`decision #12` for one.)

## Output
- claude, codex: allow prints nothing. Deny prints
  `{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"deny","permissionDecisionReason":"<reason>"}}`.
- antigravity: allow prints `{}`. Deny prints `{"decision":"deny","reason":"<reason>"}`.
- Always exit 0. Any error at all means allow.

## Tests
- `parseQuestions` for each harness with the inputs from harness-checks.md,
  and for another tool, a missing `questions`, a malformed body.
- `decide` for each branch.
- `toCallout`: 1, 2, 6 and 7 options; a 161-character label; duplicate
  labels in different case; a 250-character question; multi-select kept and
  dropped; descriptions that repeat the label.
- `main` end to end with a fake `hc` on `PATH` and a local HTTP server
  standing in for kanban: lead posts and denies, delegate denies with the
  parent, server down allows, second post failing denies with the partial
  list, unset `HC_TERMINAL_ID` allows. Check the stdout format of each
  harness.

# Claude Code Stop hook research

Read on 2026-12-17 against the feature plan in `features/callouts/PLAN.md` (lines 29-30, 68-72) and the hook sketch in `features/callouts/notes/design.md` (lines 56-61). The Claude Code answers come from the official pages https://code.claude.com/docs/en/hooks and https://code.claude.com/docs/en/hooks-guide. Both fetched without a redirect failure. The fetched reference was saved at `/Users/jenkinsdev/.local/share/opencode/tool-output/tool_285027c3b001LEVSo0XTgaNYi2` and the guide at `/Users/jenkinsdev/.local/share/opencode/tool-output/tool_285027c35001DCz6mdPAIAdIUT`; line numbers below refer to those saved copies.

## 1. Registering a Stop hook in ~/.claude/settings.json

Hooks live in a `hooks` object keyed by event name, and each event holds an array of matcher groups with an inner `hooks` array of handlers (`...tool_285027c3b001LEVSo0XTgaNYi2`, lines 247-253 and 425-433). The user file `~/.claude/settings.json` applies to all projects (lines 261-275). If the file already has a `hooks` key, add `Stop` as a sibling of the existing event keys under that one object (`...tool_285027c35001DCz6mdPAIAdIUT`, guide section "Set up your first hook", lines 53-68). The `Stop` event has no matcher support, and any `matcher` field on it is silently ignored (`...tool_285027c3b001LEVSo0XTgaNYi2`, lines 339 and 450-458). A handler needs `type` and, for a command hook, `command`; `timeout` is optional and counted in seconds (lines 443-455 and 473-484).

```json
{
  "hooks": {
    "Stop": [
      {
        "hooks": [
          {
            "type": "command",
            "command": "/absolute/path/to/stop-hook.sh",
            "timeout": 30
          }
        ]
      }
    ]
  }
}
```

Without `args`, the command string runs through `sh -c` on macOS and Linux; with `args`, `command` is spawned directly and `args` is passed as the argument vector (lines 486-517). The script must be executable. `install.sh` would need to merge the `Stop` key into the existing `hooks` object rather than replace it, as the guide's sibling-key example shows.

## 2. Stdin JSON for the Stop event

Common input fields are documented in the table at lines 775-793 of `...tool_285027c3b001LEVSo0XTgaNYi2` and copied here:

- `session_id`: "Current session identifier" (line 779).
- `prompt_id`: "UUID identifying the user prompt currently being processed. Matches the `prompt.id` attribute on OpenTelemetry events, so you can correlate hook output with telemetry. Absent until the first user input" (line 780).
- `transcript_path`: "Path to conversation JSON. The transcript file is written asynchronously and may lag the in-memory conversation, so it may not yet include the current turn's most recent messages when a hook fires. Hooks that need the final assistant text of the current turn should use `last_assistant_message` on Stop and SubagentStop instead of reading the transcript" (line 783).
- `cwd`: "Current working directory when the hook is invoked" (line 784).
- `scratchpad_dir`: "Path to the session's scratchpad directory, where Claude keeps temporary working files. Absent when the session has no scratchpad or the temp directory is unavailable. Requires Claude Code v2.1.257 or later" (line 785).
- `permission_mode`: "Current permission mode: `default`, `plan`, `acceptEdits`, `auto`, `dontAsk`, or `bypassPermissions`" (line 786). The Stop input example includes `"permission_mode": "default"` (line 3031).
- `effort`: object whose `level` is the effort level; "Present for `PreToolUse`, `PostToolUse`, `Stop`, `SubagentStop`, and other events with a tool-use context, on models with effort" (line 787).
- `hook_event_name`: "Name of the event that fired", which is `"Stop"` (line 788).
- `agent_id` and `agent_type`: identifiers for the subagent, in-process teammate or `--agent` session a hook fires in; `agent_type` is present when the session uses `--agent` or the hook fires inside a subagent (lines 789-793).

The Stop-specific fields are listed in the "Stop input" section at lines 2994-3056 of the same file:

- `stop_hook_active`: "The `stop_hook_active` field is `true` when Claude Code is already continuing as a result of a stop hook. Check this value or process the transcript to avoid blocking on a condition that will never resolve." (line 2996). The table in the SubagentStop docs also gives the type as boolean in the example (line 3035).
- `last_assistant_message`: "The `last_assistant_message` field contains the text content of Claude's final response, so hooks can access it without parsing the transcript file. ... the transcript file isn't guaranteed to include the final message at Stop time on all versions." (lines 3000 and 3004).
- `background_tasks`: array of in-flight background tasks; entries have `id`, `type`, `status`, `description`, and optional `command`, `agent_type`, `server`, `tool`, `name` (lines 3006-3021). It is empty when nothing is in flight.
- `session_crons`: array of session-scoped scheduled wakeups, each with `id`, `schedule`, `recurring`, and `prompt` (lines 3023-3028). It is empty when nothing is scheduled.

The official Stop input example (lines 3030-3055) is:

```json
{
  "session_id": "abc123",
  "transcript_path": "~/.claude/projects/.../00893aaf-19fa-41d2-8238-13269b9b3ca0.jsonl",
  "cwd": "/Users/...",
  "permission_mode": "default",
  "hook_event_name": "Stop",
  "stop_hook_active": true,
  "last_assistant_message": "I've completed the refactoring. Here's a summary...",
  "background_tasks": [
    {
      "id": "task-001",
      "type": "shell",
      "status": "running",
      "description": "tail logs",
      "command": "tail -f /var/log/syslog"
    }
  ],
  "session_crons": [
    {
      "id": "cron-001",
      "schedule": "0 9 * * 1-5",
      "recurring": true,
      "prompt": "check the build"
    }
  ]
}
```

The docs also state that Stop "Runs when the main Claude Code agent has finished responding. Does not run if the stoppage occurred due to a user interrupt. For that case, use Interrupt. API errors fire StopFailure instead of Stop." (lines 2984-2990). JSON from `last_assistant_message` is the final response text, not the tool history.

## 3. Holding the turn open and giving the agent an instruction

The docs list three ways a Stop hook can keep the agent working (`...tool_285027c3b001LEVSo0XTgaNYi2`, lines 3058-3090):

1. Exit code 2 with a message on stderr. "The message that comes with the block is your hook's stderr. If your hook also printed JSON that makes a blocking decision, Claude Code uses that decision's reason instead." (lines 878-881). For Stop, "A hook that blocks by exiting 2 routes the same way as `reason`: Claude receives the stderr message as the explanation for why it should continue." (lines 3064-3065). One exception: on `Stop`, `SubagentStop`, `TaskCompleted`, `TeammateIdle` and a plugin's `UserPromptSubmit`, if stdout is blank and stderr contains `No such file` or `can't open` in any letter case, Claude Code assumes a missing script and treats exit 2 as a non-blocking error (line 855).
2. Exit 0 and print JSON on stdout with top-level `"decision": "block"` and `"reason"`. The docs: "`decision`: `"block"` prevents Claude from stopping. Omit to allow Claude to stop"; "`reason`: Tells Claude why it should continue" (lines 3062-3063). Example from lines 3068-3072:

```json
{
  "decision": "block",
  "reason": "The tests still fail. Fix them before you stop."
}
```

Claude receives the reason as the explanation for why it should continue. Print only the JSON object on stdout, with nothing else around it, so Claude Code reads it as JSON output (lines 1140-1152). A `hookSpecificOutput.additionalContext` with `hookEventName: "Stop"` is the non-error variant: the conversation continues and Claude receives the text, and the terminal transcript shows a line like `Stop hook says: Please run the test suite before finishing` (lines 1226-1229 and 3076-3090). The docs say to choose one approach per hook, exit 2 with stderr or exit 0 with JSON (lines 1136-1138). If JSON includes `continue: false`, that takes precedence over exit code 2 on Stop, so Claude ends its turn; leave it out to keep working (lines 884-887). A `decision: "block"` JSON is also what the docs recommend over exit 2 when stderr may contain those filename strings (line 855).

The agent keeps working and sees the stderr, `reason` or `additionalContext`; this is the hook's way of giving it one more instruction before stopping. Prompt-based Stop hooks can do the same by returning `"ok": false` with a `reason`, unless they also return `"impossible": true` (`...tool_285027c35001DCz6mdPAIAdIUT`, lines 861-879). When Claude returns structured output that matches a JSON schema, the `Stop` hook runs but cannot keep Claude working (reference lines 3090-3091).

## 4. stop_hook_active and loop prevention

`stop_hook_active` is `true` when Claude Code is already continuing because of a stop hook (reference line 2996). The guide says a hook must parse this field and exit early when it is `true`, with this example (`...tool_285027c35001DCz6mdPAIAdIUT`, lines 1043-1057):

```bash
INPUT=$(cat)
if [ "$(echo "$INPUT" | jq -r '.stop_hook_active')" = "true" ]; then
  exit 0  # Allow Claude to stop
fi
```

Claude Code enforces an additional cap: after stop hooks have continued the turn eight times in a row, it overrides the next block and ends the turn (reference lines 2997-2999; guide lines 1043-1047). The count of consecutive continuations resets each time Claude calls a tool (line 2999). The cap can be raised with `CLAUDE_CODE_STOP_HOOK_BLOCK_CAP` (line 3000). For the design's "fired once this turn" rule (`features/callouts/notes/design.md`, lines 58-61), `stop_hook_active` only says a stop hook already continued this turn. It does not say whether this specific hook already fired, so a script that wants one block per turn needs its own check or relies on this flag plus the transcript state.

## 5. Environment and timeout

"A hook process inherits the parent environment. Claude Code removes variables from it, including these: The `OTEL_*` exporter variables, `CLAUDE_CODE_OAUTH_TOKEN`, ... For most hooks, the variables that the environment scrub removes when you set `CLAUDE_CODE_SUBPROCESS_ENV_SCRUB` to `1`" (reference lines 823-830). In a HIPAA configuration it also removes Anthropic credentials (line 831). `HC_TERMINAL_ID` is not in any removal list in these docs, so it is readable by the hook if it is present in the environment of the `claude` process and is not removed by a scrub setting. A hook can also read `CLAUDE_PROJECT_DIR` (lines 636-640 and 517). The docs do not say that hooks receive custom variables unless the parent process has them, so the callouts installer and the thing that launches Claude with `HC_TERMINAL_ID` both need to put it in Claude's environment; UNKNOWN from these pages whether Herdr does that today.

Default timeout: "By default, a `command`, `http`, or `mcp_tool` hook can run for 600 seconds, a `prompt` hook for 30, and an `agent` hook for 60. ... These events have their own defaults: `UserPromptSubmit`, `Interrupt`, `PreModelSwitch`, and `PostModelSwitch`: 30 seconds; `MessageDisplay`: 10 seconds; `SessionEnd`: hooks share a 1.5-second budget" (reference lines 941-948). `Stop` is not in that event-specific list, so a command Stop hook defaults to 600 seconds. `timeout` in the handler sets a smaller value in seconds (lines 450-451).

## 6. Stop versus SubagentStop

`Stop` runs when the main Claude Code agent has finished responding; `SubagentStop` is a separate event that "Runs when a Claude Code subagent has finished responding. Matches on agent type, same values as SubagentStart." (reference lines 55, 2830-2832 and 2984-2990). SubagentStop input adds `stop_hook_active`, `agent_id`, `agent_type`, `agent_transcript_path` and `last_assistant_message`; `transcript_path` is the main session's transcript while `agent_transcript_path` is the subagent's own file under a nested `subagents/` folder (lines 2834-2838). It also carries the parent session's `background_tasks` and `session_crons` (lines 2847-2848). SubagentStop can block with `decision: "block"` and `reason`, or return `hookSpecificOutput.additionalContext` with `hookEventName: "SubagentStop"` (lines 2864-2866). Hooks defined in a subagent's frontmatter convert `Stop` to `SubagentStop` (line 711), and hooks from settings files run inside subagents for tool events (lines 277-280). Signal for a Stop hook: a hook registered in `~/.claude/settings.json` under `Stop` gets the main agent's Stop, while subagent completion is reported to the separate `SubagentStop` event and carries `agent_id`/`agent_type` on SubagentStop.

## 7. Transcript format and a real file

The Claude Code hooks docs describe `transcript_path` only as "Path to conversation JSON" (reference line 783) and every example uses a `.jsonl` name under `~/.claude/projects/.../<session-id>.jsonl` (for example lines 3032, 2853 and 2860). They state that the file is written asynchronously and may lag the in-memory conversation, including missing the current turn's most recent messages at Stop time (line 783), and that SubagentStop transcripts live under a nested `subagents/` folder as `agent-<id>.jsonl` (lines 2835-2836). The hooks pages do not document the line-by-line record schema, so the exact schema is UNKNOWN from the official hooks documentation. The Codex hooks page says explicitly that its transcript format is not a stable interface, which is a separate harness and not evidence about Claude Code.

Read-only inspection of the newest transcript in `~/.claude/projects/-Users-jenkinsdev-Code-jenkins-mission-control/`, file `1fcd0a07-17cf-4cdb-bccf-724efa41e7f6.jsonl` (331 lines, modified 2026-12-17 12:17):
- Line 1 is a `mode` record with `sessionId` and no `message`; lines 2-4 are `session-owner`, `atis-latch` and `api-request-route` records. Across the file the `type` values include `assistant` (54), `user` (36), `attachment` (32), `api-request` (24), `session-owner` (18), `permission-mode` (18), `mode` (18) and other bookkeeping records.
- Line 272 is a real user message: `type: "user"` and `message.content` is a string (length 294), with top-level fields including `cwd`, `sessionId`, `uuid`, `parentUuid`, `timestamp`, `isSidechain`, `promptId`, `promptSource`, `turnOrigin`, `turnPosition`, `turnPromptId`, `permissionMode`, `gitBranch`, `entrypoint` and `version`.
- Tool calls are `type: "assistant"` records whose `message.content` is an array containing objects `{ "type": "tool_use", "name": "...", "id": "...", "input": {...} }`. Tool results are `type: "user"` records whose `message.content` is an array whose items have `type: "tool_result"`, for example lines 288, 289, 295, 309 and 322; these are not real user prompts.
- After line 272 there are four tool_use blocks: `Skill` at line 287 and `Bash` at lines 294, 308 and 321. No `mcp__*` tool appears in this transcript, so `mcp__kanban__post_callout` was not called there.

A script can therefore find the last real user message by scanning records from the end for `type === "user" && typeof message.content === "string"` (or a content array with no `tool_result`/only a text block if that shape appears in other versions), then scan forward from that line and count `tool_use` blocks in assistant records. A tool named `mcp__kanban__post_callout` was called in that span when any of those blocks has `name === "mcp__kanban__post_callout"`. This matches the docs' MCP naming pattern `mcp__<server>__<tool>` (reference lines 369-384). Important caveat: at Stop time the docs say the transcript may lag and miss the most recent messages (line 783), so a hook should tolerate the file not yet containing the turn's last records. Also, `typeof message.content === "string"` is observed in this file; the docs do not promise it, so treat the record schema as empirical where the docs are silent.

Working Node one-file sketch (run read-only against the newest transcript):

```js
import fs from "node:fs";

const file = process.argv[2];
const lines = fs.readFileSync(file, "utf8").split("\n").filter(Boolean);

let lastRealUser = -1;
for (let i = 0; i < lines.length; i++) {
  const r = JSON.parse(lines[i]);
  if (r.type === "user" && r.message && typeof r.message.content === "string") {
    lastRealUser = i;
  }
}

const toolCalls = [];
let postedCallout = false;
for (let i = lastRealUser + 1; i < lines.length; i++) {
  const r = JSON.parse(lines[i]);
  if (r.type !== "assistant" || !r.message || !Array.isArray(r.message.content)) continue;
  for (const b of r.message.content) {
    if (b.type === "tool_use") {
      toolCalls.push({ line: i + 1, name: b.name });
      if (b.name === "mcp__kanban__post_callout") postedCallout = true;
    }
  }
}

console.log(JSON.stringify({
  file,
  lastRealUserLine: lastRealUser + 1,
  toolCallCount: toolCalls.length,
  toolCallNames: toolCalls.map((t) => t.name),
  postedCallout
}, null, 2));
```

Running this sketch on `1fcd0a07-17cf-4cdb-bccf-724efa41e7f6.jsonl` printed `lastRealUserLine: 272`, `toolCallCount: 4`, `toolCallNames: ["Skill", "Bash", "Bash", "Bash"]` and `postedCallout: false`. The sketch reads the whole file with `fs.readFileSync` to keep it short; a real hook that must measure a short turn without reading much can read backwards in chunks from the end until it finds the last real user message, or use `last_assistant_message` and the file's tail.

## 8. Codex CLI and OpenCode stop hook equivalents

Codex CLI has an equivalent. The official Codex hooks page fetched from https://developers.openai.com/codex/hooks (sections "Hooks", "Config shape", "Stop") documents a `Stop` event and a `SubagentStop` event. Hooks load from `$CODEX_HOME/hooks.json` (user), `.codex/hooks.json` (trusted project), system paths, inline `[hooks]` in `config.toml`, and plugins; `hooks.Stop` is a matcher group with `hooks` handlers, `matcher` is ignored for `Stop`, and command and MCP tool handlers are supported. A Codex `Stop` hook gets `session_id`, `transcript_path`, `cwd`, `hook_event_name`, `model`, `permission_mode`, `turn_id`, `stop_hook_active` and `last_assistant_message`. It keeps Codex going with top-level `{"decision": "block", "reason": "..."}` (exit 0) or exit code 2 with a reason on stderr. Codex creates a new continuation prompt from the `reason` text. `continue: false` in any matching Stop hook takes precedence over continuation decisions. The default timeout is 600 seconds for most hooks. The Codex config reference at https://developers.openai.com/codex/config-reference (the `hooks` and `features.hooks` rows) also lists `Stop` as a supported hook event. Non-managed Codex hooks must be reviewed and trusted with `/hooks` before they run. Codex's docs say its transcript format is not a stable interface for hooks.

OpenCode has a plugin system with hooks, but the official server plugin page fetched from https://opencode.ai/docs/build/plugins/server/ (sections "Hooks", "Sessions", "Session reference") lists session hooks `prompt`, `context`, `compaction`, `generate`, `title`, `experimental.model.resolve`, `model.request`, `http.request`, `http.response`, `experimental.ws.handshake`, `experimental.ws.send`, `experimental.ws.receive` and `retry`, plus permission, push, shell and tool hooks. There is no documented Stop or turn-end hook that can block the agent from stopping and feed an instruction back into the turn. OpenCode does expose a public event stream (`ctx.event.subscribe`) and session APIs such as `ctx.session.prompt`, but the fetched page does not document a supported way to inject a stop-hook instruction at turn end. So for OpenCode the equivalent is UNKNOWN: no documented blocking Stop hook was found, although a plugin might emulate part of it through events and a follow-up prompt. The plan's decision to cover Claude Code only for the first version (`features/callouts/PLAN.md`, lines 68-72 and 96-98) should note that Codex now documents a Stop hook too, if it still wants Codex out of scope.

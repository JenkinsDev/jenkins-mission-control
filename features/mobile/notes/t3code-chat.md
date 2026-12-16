<!-- Research by a DeepSeek agent on pingdotgg/t3code @ 9faab3bc (2026-12-16, MIT). Start with t3code.md, which says what the lead checked. -->

# Turning agent sessions into a chat (T3 Code)

## Best finds

1. **Outside sessions are imported as one-off snapshots, not followed live.** T3 scans
   `~/.claude/projects`, `~/.codex/sessions` and Pi sessions, groups transcripts by `cwd`,
   keeps a capped window (first user message plus latest, 200 max), and creates a new T3
   thread bound to the native session id for later resume. No watcher exists; the scan runs
   only on import. Our proxy must follow files itself, but the windowing and file identity
   fields are worth copying. IDEA. `AgentSessionScanner.ts:1918-1978`, `719-734`, `92`;
   `AgentSessionImporter.ts:229-270`.

2. **Claude JSONL is full of UI noise a naive role mapper will show.** T3 hides
   `isSidechain`, `isMeta` and `isCompactSummary` records, strips
   `<local-command-stdout>`, `<bash-stdout>`, `<command-name>` and `<task-notification>`
   envelopes, maps `attachment` with `queued_command` to a user turn, and turns
   `<bash-input>` into `!cmd`. Quote: "Claude Code records its own UI as user turns". COPY.
   `AgentSessionScanner.ts:367-369`, `446-521`.

3. **Stream JSON fields while reading, never parse the whole record.**
   `createTranscriptJsonReader` tokenises each line and keeps only schema-selected paths,
   so a pasted image or huge tool payload stays out of memory. Quote: "Screenshot-heavy
   transcripts can reach GiB; select fields while streaming to avoid allocating payloads."
   Also "Claude writes cwd before message, so a record with a large image need not be read
   to its end." COPY. `AgentSessionJson.ts:49-57`, `97-158`; `AgentSessionScanner.ts:77-96`,
   `1376-1427`.

4. **Following a live file: byte cursor, inode check, defer partial lines.**
   `readContainedWorkflowFile` reads only complete lines from an offset, resets to 0 when
   the inode changes or the file shrinks, skips one over-cap line so the cursor can advance,
   and does not count a half-written last line as truncation. Quote: "Defer partial lines;
   skip single over-cap lines so the cursor can advance." COPY. `workflowFileRead.ts:26-31`,
   `86-102`; `workflowAgentTranscript.ts:41-53`.

5. **Resumable transcript parsing with a guard hash.** The usage reader saves `fileId`
   (dev:ino), `resumeOffset` and a hash of the 64 bytes before the offset, resuming only when
   the hash matches. Unterminated tail records stay out of the committed position so the
   next scan rereads them; above 8 MiB it switches to streaming field selection. COPY.
   `usageTranscriptReader.ts:31-48`, `52`, `394-405`, `477-488`.

6. **Clip bulky item bodies on the wire, fetch full text on expand.** Settled reasoning over
   240 chars ships as a 200-char preview with `textOmitted`; subagent prompt/result previews
   are 280/320 chars; checkpoint file lists cap at 200; dynamic tool values clip at 16 KiB.
   The phone renders one-line work rows and calls `getTurnItem` only when a row opens.
   IDEA + COPY. `WireProjection.ts:32-40`, `113-146`, `190-209`, `512-521`;
   `itemDetail.ts:318-338`; `thread-work-log.tsx:1084-1085`, `1224-1248`.

7. **Mobile list tuning for long chats.** LegendList gets `maintainVisibleContentPosition`,
   `maintainScrollAtEnd`, `getFixedItemSize` for known-height rows, `estimatedItemSize={180}`
   and `drawDistance={500}`. Quote: "every row above the viewport is assumed to be
   estimatedItemSize tall, and scrolling up through unmeasured content corrects each row's
   height as it mounts, the feed visibly jumps." On width/font change they capture the row
   under the reading line and restore that ratio after re-measure. IDEA.
   `ThreadFeed.tsx:5004-5007`, `5069-5073`, `5283-5319`;
   `thread-feed-scroll-position.ts:49-63`.

8. **Questions and approvals are structured cards, not chat text.**
   `user_input_request` carries questions with options, `multiSelect`, `allowCustomAnswer`,
   `required`; `approval_request` carries `requestKind`, prompt/reason and option list.
   Mobile draws a collapsible question card and an approval card with Allow once / Allow
   session / Decline; buttons disable when `responseCapability !== "live"`. Quote: long
   prompts sit in a "height-capped box that scrolls on its own, so long prompts never push
   the approval buttons off-screen." IDEA, with the stale-callback caveat.
   `orchestrationV2.ts:1747-1766`, `2237-2244`, `2282-2293`;
   `PendingApprovalCard.tsx:43-53`, `122-183`; `PendingUserInputCard.tsx:258-402`.

## How it works

**Does T3 read or follow outside sessions?** It reads Claude, Codex and Pi transcripts for
import only; the scan hard-codes those three sources, so OpenCode is not imported
(`AgentSessionScanner.ts:1989`). Imported threads are created stopped with a native resume
cursor; later turns use T3's SDK-driven providers (`AgentSessionImporter.ts:256-270`). It
also reads Claude JSONL live for its own sessions: detecting messages appended by a
terminal `claude --resume` to a live process (`ClaudeAdapter.ts:1492-1527`,
`14958-14970`), and tailing a subagent `agent-<taskId>.jsonl` every 1s until its first
reply (`ClaudeAdapter.ts:471-476`, `9312-9341`).

**Record types mapped, skipped or merged.**
- Claude: only `user`/`assistant` text is kept; tool_use/tool_result blocks are dropped by
  `extractText` (text blocks only). Hidden: sidechain, meta, compact summary. Queued
  commands map to user; UI output and slash envelopes are cleaned; compaction-titled
  sessions are skipped. `AgentSessionScanner.ts:337-347`, `367-369`, `446-521`,
  `637-638`, `767-786`.
- Codex: `session_meta` gives the id, `turn_context` the model; `event_msg/user_message`
  is canonical and the duplicate `response_item` user message is dropped by comparing text
  in the turn; subagent rollouts are skipped by `payload.source.subagent`; `.jsonl.zst` is
  supported; a rewound rollout's `history_base` byte prefix is loaded from the older
  rollout or `archived_sessions`. `AgentSessionScanner.ts:205-210`, `422-435`, `686-716`,
  `789-822`, `971-980`, `2412-2482`.
- Pi: entries form a tree; only the path from the last entry to the root is used ("Pi
  keeps abandoned branches in the file"). `AgentSessionScanner.ts:582-602`.
- Tool calls, diffs, thinking and parallel tool calls are not read from transcripts in T3
  chat; provider adapters emit turn items. `orchestrationV2.ts:2215-2280`, `2395-2420`.
- Fork/resume: Claude forks go through the SDK worker (`forkSession`); background
  compaction copies the session with new ids and the adapter resolves cursors in the copy.
  `claudeHistoryWorker.ts:29-43`, `ClaudeAdapter.ts:16701-16725`.

**How it matches a running process to a session file.** No PID-to-transcript matching.
Transcripts are attributed to projects by their recorded `cwd`, grouped by provider
instance and cwd (`AgentSessionScanner.ts:1918-1978`). Claude's file is found by session
id across project folders (`ClaudeAdapter.ts:14958-14970`); subagent files by
`<sessionId>/subagents/agent-<taskId>.jsonl` (`ClaudeAdapter.ts:9312-9341`). `ps` is only
used to kill processes carrying T3's launch marker, via `/proc/<pid>/environ` on Linux and
`ps -E` on macOS (`ClaudeAdapter.ts:602-621`, `662-705`, `1718-1760`).

**Huge files, partial last lines, rotation.** Caps: 4 GiB per transcript, 200 imported
messages, 32 MiB selected history, 100 imports, 100k records
(`AgentSessionScanner.ts:90-96`). Transcripts are re-statted after reading and rejected if
size/mtime/device/inode/birthtime changed (`990-1027`, `1494`, `1602`). A trailing record
with no newline is finished at EOF (`1594-1601`); `readCwd` accepts a record once its
top-level `cwd` string ends (`1376-1427`). Usage resumes at a guarded offset and separates
tentative tail records (`usageTranscriptReader.ts:31-48`, `477-488`). Claude tail reads pop
the unfinished last line before parsing (`ClaudeAdapter.ts:15032-15064`). The task-output
tail resets its offset when the file shrinks and skips partial UTF-8 at the cut
(`ClaudeTaskOutputTail.ts:95-115`).

**Tool calls, diffs, thinking and long output on the phone.** Turn items: `reasoning`,
`file_change` (diffStr/oldStr/newStr), `command_execution` (input/output), `dynamic_tool`,
`file_search`, `web_search`, `subagent`, `checkpoint`, `compaction`, `approval_request`,
`user_input_request` (`orchestrationV2.ts:2215-2420`). Consecutive tool and reasoning steps
group into one row; the header summarises with "Thought (xN)" or up to two action labels,
and only the newest running thought shows live (`presentation.ts:862-940`,
`threadFeed.ts:2975-3054`). Rows are single-line pressables; tapping fetches `getTurnItem`
and renders output, call lines, reasoning or diff detail (`thread-work-log.tsx:1084-1090`,
`1209-1250`). Collapsed tool groups are nested lists capped at 256pt with edge fades;
reasoning groups are a `max-h-96` ScrollView (`thread-work-log.tsx:458-485`, `660`,
`724-796`). File reads show at most 2000 lines (`itemDetail.ts:354`).

**AskUserQuestion and permissions.** Both are turn items in the feed plus pending request
state above the composer. Questions are typed: `id`, `header`, `question`, `options` with
label/description/value/preview, `multiSelect`, `minSelections`, `allowCustomAnswer`,
`initialAnswer`, `required` (`orchestrationV2.ts:1747-1766`, `2237-2244`). The card
collapses to an "N questions" chip; expanded it shows radio/checkbox option rows, optional
previews, free text with attachments, Submit, Collapse, Stop and optional Dismiss
(`PendingUserInputCard.tsx:202-231`, `258-402`). Approvals default to Allow once / Allow
session / Decline with primary/danger/secondary tones; without `responseCapability ===
"live"` the card says the provider process is gone (`PendingApprovalCard.tsx:43-53`,
`122-151`).

**Long lists, smoothness and scroll position.** Main feed is LegendList with item types
for recycling, fixed sizes for fold/toggle rows and measured sizes for markdown; size
caches clear on font/width change and the reading line is restored
(`ThreadFeed.tsx:5004-5073`, `5283-5319`). Nested work groups are their own fixed-height
LegendList remembering `rowId`, offset within row and scroll offset per group
(`thread-work-log.tsx:705-796`; `thread-feed-scroll-position.ts:1-7`). The thread list
preserves position when new active rows insert above (`thread-list-scroll-anchor.ts:84-120`).

**OpenCode.** T3 does not read OpenCode chat history from disk; chat talks to an OpenCode
server (configured `serverUrl` or one T3 starts) through its HTTP SDK
(`OpenCode2Server.ts:174-206`). Usage is read from SQLite `opencode.db*` with
`busy_timeout = 100`, tables `message`/`session_message`, fork dedupe via
`fork_boundary`/`seq`, plus legacy `storage/message/*.json`
(`provider-opencode/src/server/usage.ts:411`, `501-566`, `705-760`).

## Does not transfer

- Importing threads with resume cursors depends on provider SDK resume and T3 owning the
  agent process.
- Claude history uses `@anthropic-ai/claude-agent-sdk` (`getSessionMessages`, `forkSession`,
  `getSubagentMessages`) in a worker; our proxy must parse JSONL itself
  (`claudeHistoryWorker.ts:1-5`).
- Chat rendering is driven by adapter events and orchestration projections, not by reading
  transcripts.
- Mobile UI is React Native + LegendList + Reanimated + gt-react-native.
- MCP outside-agent docs are the reverse direction: external agents controlling T3 threads
  over MCP (`docs/user/outside-agents.md:3`, `38-42`).

## Unknown

- How OpenCode's SQLite stores assistant parts (text, tool, diff) for chat; T3 only queries
  it for usage and uses the HTTP API for chat (`usage.ts:501-566`).
- Whether Codex/Claude adapters read rollouts as a broader history fallback; I only
  confirmed the targeted reads above.
- Live-tailing latency and robustness for Claude subagent transcripts beyond the 250 ms
  task-output tail and 1 s subagent poll constants.
- Android scroll behaviour beyond the tap-focus comment in `ThreadFeed.tsx:5310-5311`.

# What T3 Code teaches our phone app

Source: `pingdotgg/t3code` at `9faab3bc` (2026-12-16). The code is MIT, so
copied code keeps its licence notice. Its names, logos and icons are not
covered by that licence. Details are in `t3code-terminal.md`,
`t3code-chat.md`, `t3code-connection.md` and `t3code-ux.md`.

## Use
Read in the source by the lead unless marked "agent only".

| What | Where in T3 Code | Why |
|---|---|---|
| Browser terminal on Ghostty's engine (774 KB WASM, canvas, touch scrolling, IME handling) | `apps/web/src/terminal/ghostty/` | Same engine family as Herdr. Candidate for our web terminal |
| Android terminal view in Kotlin | `apps/mobile/modules/t3-terminal/android/` | The fallback if the web keyboard fails |
| Claude transcript cleanup | `apps/server/src/project/AgentSessionScanner.ts:367-521` | Hides UI records, and keeps prompts sent while Claude works, which are saved as attachments |
| Following a growing file | `apps/server/src/orchestration-v2/workflowFileRead.ts:74-104` | Byte offset, inode check, half-written last line left for the next read |
| Reconnect after sleep | `packages/client-runtime/src/connection/supervisor.ts:66-96` | Probe the old socket, open a second after 150 ms, keep whichever answers |
| Heartbeat every 20 s | `apps/server/src/socketHeartbeat.ts` | Stops idle sockets from being closed |
| `tailscale serve` checks | `packages/tailscale/src/tailscale.ts:474-487` | Serve can exit 0 without configuring anything |
| Enter is CR, never LF | `packages/client-runtime/src/mobileTerminalInput.ts:64-67` | Agents read LF as Ctrl+J, a new line |
| Viewport and keyboard detection | `apps/web/index.html:5-8`, `apps/web/src/lib/softwareKeyboard.ts` | Keeps the message box above the keyboard |
| Short tool rows, full output loaded on tap | `WireProjection.ts`, `itemDetail.ts` (agent only) | Keeps long chats light |
| Queue or steer while the agent works | `ThreadComposer.tsx` (agent only) | Makes it clear when a message lands |

## Do differently
- T3 imports outside sessions once and doesn't follow them. Ours must follow
  them live.
- T3 has no background notifications without its cloud relay, and no service
  worker or Web Push. We need our own Web Push.
- T3 lets the Mac sleep while an agent waits for a person. We must not.
- T3's phone home list doesn't put "needs you" first (agent only). Our Inbox
  does.
- T3's key bar is fixed. Ours is a file we can edit.

## Test on the S24
- The browser terminal clears its text box after every input and has no
  `beforeinput` or delete handling. Backspace from an Android keyboard may
  be lost. The Android view has code for exactly this case.
- It also has no key bar and imports a few T3 helpers that need replacing.
- `t3code-terminal.md` says a web app can't catch keyboard deletes. That is
  not proven.
- Nothing here was run on a device.

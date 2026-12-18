# TODO

## 1. Foundations
- [x] Repo rules: every feature on desktop and phone (`AGENTS.md`, `CLAUDE.md`)
- [x] Contract between bridge, readers and app (docs/contracts/mobile.md)
- [x] Bridge: hc client, state, terminal streams, actions
- [x] Bridge: server, pairing, Tailscale, kanban and usage pass-through
- [x] Reader: Claude Code transcripts
- [x] Readers: Codex and OpenCode
- [x] App: data layer for several machines, reconnect, merged inbox
- [x] App: Expo project, native terminal and message box, test screen
- [x] Bridge running on this Mac with `tailscale serve`
- [ ] User tries typing on the S24: backspace, autocorrect, paste, swipe typing

## 2. Design, with the user
- [x] Direction picked: Valley (`design/mobile-r1.html`, number 2)
- [x] Inbox and Agent: approved, round 2 (`design/mobile-r2.html`)
- [x] New, machine first: approved, round 3 (`design/mobile-r3.html`)
- [x] Round 2 of Kanban, Spaces, Usage, machines and pairing

## 3. Screens
- [x] Shared pieces in `src/ui` (`notes/ui.md`)
- [x] Pairing and machines, scanning or typing the code (not tried on a phone yet)
- [x] Desktop: Pair a phone window with QR and code (the user still tries it)
- [x] Inbox (code and tests; not seen on a phone yet)
- [x] Agent: chat, live terminal, menu
- [x] One question panel for Claude, Codex, OpenCode and Antigravity (`notes/ui.md`)
- [ ] OpenCode's permission prompt: see one, then read it in `menu.mjs`
- [x] Kanban: board, priority, dependencies, card, columns, projects, archive (not tried on a phone yet)
- [x] New (code and tests; not seen on a phone yet)
- [x] Spaces (code and tests; not seen on a phone yet)
- [x] Usage (code and tests; not seen on a phone yet)
- [x] Bridge refreshes usage when a phone asks and the reading is over a minute old
- [x] Usage sectioned by machine with machine chips (notes/ui.md, Usage by machine)
- [x] Enter makes a new line in the message box; wrapped list items stay in their list
- [x] Links to files open a file page (`file.read`) (docs: docs/setup/mobile.md)
- [x] Links to localhost open in a web view through port 4319 (`web.open`) (docs: docs/setup/mobile.md)
- [ ] Chat spacing, version 3 (notes/ui.md)
- [ ] Messages from other agents folded, design 2d (notes/ui.md)
- [ ] Desktop agent chat: restyle to match the phone's new chat (the phone redesign covers the phone only, agreed 2026-12-17)
- [ ] Claude chats on a Linux machine: waiting on the procStart check output

## 4. Notifications
- [x] Plan without Firebase (notes/notifications.md)
- [x] Decided: a permanent quiet entry in the notification drawer is fine
- [ ] Decide whether finished agents alert too
- [ ] Needs you, finished, cleared when read

## Callouts
- [ ] Callouts on the phone. The desktop gets them first and the phone side
  is built with the phone redesign's phase 1. David agreed to this gap on
  2026-12-17 (features/callouts/PLAN.md).

## Inbox columns
- [ ] The desktop Inbox shows its sections as lanes with big counts
  (features/inbox-columns/PLAN.md). The phone keeps its own home screen
  from the phone redesign. David agreed to this gap on 2026-12-17.

## 5. Finish
- [ ] `install.sh` installs and starts the bridge, on macOS and Linux
- [ ] Other machines' agents can use the shared Kanban board
- [x] Docs: docs/setup/mobile.md, index, overview, new machine, README
- [ ] Voice input in the agent chat composer is phone only (MC-45). The desktop chat has macOS dictation; the user agreed to the gap on 2026-12-17.

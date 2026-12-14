# TODO

- [x] Research usage data per harness and account (notes/usage-*.md)
- [x] Round 10: usage by account and machine, new settle behaviour
- [x] Check every feature against Herdr's API (notes/feasibility-*.md)
- [ ] Test terminal.peek from the Inbox layout and the anchored Popup confirm
- [ ] Decide what ⌘1/⌘2 do (they select tabs 1 and 2 today)
- [ ] Prove a usage collector on one machine: hc run --keep, writes a secret-free JSON snapshot, a mod reads it with readTextFile({on})
- [x] Decide how OpenCode Go usage is read: documented endpoint with a Go API key the user creates
- [x] Study how T3 Code reads usage (notes/t3code-*.md, summary in notes/usage-sources.md)
- [x] Decide on the Claude SDK experimental usage method: accepted, show "couldn't read" if it changes
- [x] Pick a design and plan the build (BUILD.md)
- [x] Phase 1: install links, hd-bar, inbox + workspace layouts, keys
- [x] Phase 2: hd-inbox cards
- [x] Phase 3: hd-peek overlay
- [x] Phase 4: hd-tabs, auto-settle, ⌃⇧S
- [ ] Phase 5: hd-new dialog
- [ ] Phase 6: usage collector and meters

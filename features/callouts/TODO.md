# Callouts TODO

See [PLAN.md](PLAN.md).

## Before building
- [x] Brief the phone redesign agent on callouts (2026-12-17)
- [x] Check whether Herdr reuses terminal addresses: it doesn't on one core (notes/herdr-findings.md)
- [x] Research the Stop hook from the docs (notes/stop-hook.md)
- [x] Try the Stop hook in a live Claude Code session (found and fixed: it did nothing when run through the install's symlink)
- [x] Find how the hook can tell a delegate from a lead: `hc get <address> --json` has `parent` (notes/herdr-findings.md)
- [x] Agree with David how the hook is installed: a skillshare hooks entry in `config/skillshare.yaml`

## Server and tools
- [x] Contract: table, routes, tools (docs: features/kanban/notes/contract.md)
- [x] Store: `callouts` table and schema version 3, with tests
- [x] REST routes, and `callouts` on `GET /cards/:id`, with tests
- [x] `post_callout` and `close_callout`, with tests
- [x] Describe callouts in docs/setup/kanban.md
- [x] Restart the live kanban server on the new code (database copied, then upgraded to version 3)

## Reminders
- [x] `extras/rules/callouts.md` written
- [x] Run `install.sh` to link the rule, after the server restart
- [x] One sentence in the MCP instructions and one line in the `start_card` reply (docs: features/kanban/notes/contract.md)
- [x] Stop hook script with tests (`extras/claude-hooks/callouts-stop.mjs`)
- [x] Stop hook install step (docs: docs/setup/overview.md, docs/setup/skillshare.md)
- [x] Install on david-desktop (2026-12-17; its database went from version 1 to 3, with a copy kept)

## Options on decisions
Agreed 2026-12-17 (callouts #16 and #19). The contract is already changed.
- [x] Contract: `options` on decisions, schema version 4, limits (docs: features/kanban/notes/contract.md)
- [x] Store: `options` column, version 3 to 4 upgrade with a copy kept, limits checked, with tests
- [x] REST and `post_callout` accept and return `options`, with tests
- [ ] Restart the live kanban server on the new code, on this Mac and on david-desktop (both databases copied, then upgraded)
- [ ] Only after the restart: `extras/rules/callouts.md` tells agents to pass `options` on a decision. Before it, the tool refuses the unknown argument.
- [x] Desktop Inbox: options as buttons on an open decision, the text field kept (docs: docs/setup/herdr.md, notes/inbox.md)
- [ ] David tries the option buttons in Herdr, after the restart
- [x] Describe options in docs/setup/kanban.md

## Desktop
- [x] First version in the existing card style, agreed with David (notes/inbox.md)
- [ ] Design round to refine the look, after the Inbox columns work lands
- [x] Inbox: open decisions raise an agent to "Needs you", unread notes show
- [x] Inbox: read, mark read, reply, answer, close (docs: docs/setup/herdr.md)
- [ ] David tries it in Herdr: open a row, answer, reply, mark read, close
- [x] Inbox files committed (afeb56f), and `main.js` with the Inbox columns work (24b7581)
- [ ] Card dialog: callouts among the notes (docs: docs/setup/herdr.md)

## Phone
- [ ] Callouts in the phone redesign's mocks (features/phone-redesign)
- [x] Record the gap in features/mobile/TODO.md
- [ ] Build with phone redesign phase 1

## Later
- [ ] A Stop hook for Codex, which documents one (notes/stop-hook.md)
- [ ] Wake a closed agent's session to deliver a reply
- [ ] Phone notifications for callouts (MC-16)

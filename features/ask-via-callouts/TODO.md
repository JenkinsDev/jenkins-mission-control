# Questions go through callouts TODO

See [PLAN.md](PLAN.md).

## Checks first (notes/harness-checks.md)
- [x] Claude: input, deny and `HC_TERMINAL_ID` confirmed (2026-12-18)
- [x] Codex: hook fires for `request_user_input` (Plan mode only, no multi-select); deny confirmed
- [x] Antigravity: `ask_question` input, deny and `HC_TERMINAL_ID` confirmed
- [x] OpenCode: no tool hook in 2.5.1; `permission.question: "deny"` removes the tool
- [ ] Can skillshare write Antigravity hooks

## Multi-select on decisions
- [ ] Contract: `multiple` on decisions, schema version 5 (docs: features/kanban/notes/contract.md)
- [ ] Store: column, upgrade 4 to 5 with a copy kept, with tests
- [ ] REST and `post_callout` accept and return `multiple`, with tests (docs: docs/setup/kanban.md)
- [ ] Restart the live kanban server on this Mac and david-desktop (ask David first)
- [ ] Desktop Inbox: checkboxes and Send for `multiple`, text field kept (docs: docs/setup/herdr.md)
- [ ] Phone: add multi-select to the callouts item in features/mobile/TODO.md

## Hook
- [ ] Shared script: a lead's questions become callouts, a delegate's go to its parent, with tests
- [ ] Claude adapter and skillshare entry (docs: docs/setup/overview.md)
- [ ] Codex adapter, skillshare entry, trust (docs: docs/setup/skillshare.md)
- [ ] Antigravity adapter and install
- [ ] OpenCode: `permission.question: "deny"` in the `deepseek-flash` template (extras/hc-templates)
- [ ] Try each harness live: a question becomes a callout, the answer comes back as a message

## Rules
- [ ] `extras/rules/callouts.md`: a lead in Herdr asks with a decision callout and ends its turn
- [ ] `extras/rules/ask-first.md` and `skills/plan-and-grill/SKILL.md:38`
- [ ] Run `install.sh`

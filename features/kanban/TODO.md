# TODO

- [x] Plan and grill, decisions recorded (PLAN.md)
- [x] Pin the REST and MCP contract (docs/contracts/kanban.md)
- [x] Server: store, REST, MCP, tests (extras/kanban/) (docs: docs/setup/kanban.md)
- [x] Review the server diff, rerun its tests (17 pass), run it on a spare port and call REST, long poll, guards and MCP tools with curl
- [x] MCP entry in config/skillshare.yaml, synced to all four agents; `skillshare mcp check kanban --live` answers with 10 tools and `claude mcp list` shows it connected. Codex, OpenCode and Antigravity have the entry but no session of theirs has called it yet
- [x] hd-new accepts prefill props (docs: docs/setup/herdr.md)
- [x] hd-kanban mod, kanban layout, hd-bar third entry, ⌘3 (docs: docs/setup/herdr.md)
- [x] Review the mod diff, `herdr-app check` every changed mod (all three pass; nothing seen in the live window yet)
- [x] Ran `./install.sh` and `scripts/herdr-reload.sh`; `hd-bar` started the server as hc terminal `mc-kanban` and `/health` answers on 4317
- [ ] Prove a mod's `fetch` reaches the server in the live window (unverified: `herdr-app check` exits before the request goes out)
- [x] Docs: docs/setup/kanban.md, docs/setup/herdr.md, docs/INDEX.md, README.md
- [x] Menus and delete confirms float at the pointer through the shared `hd-pop` mod, opened by a right click, an Alt click or the three-dot button (`herdr-app check` passes; not clicked in the live window)
- [x] Columns are wells with a header bar, and a column drags by its header to a new place (`herdr-app check` passes; not dragged in the live window)
- [x] Dragging shows the card or column at the pointer and a slot where it lands; column moves apply at once like card moves (`herdr-app check` passes; not dragged in the live window)
- [x] Night sky picture behind the board with an animated aurora and translucent columns (seen in `herdr-app shot`; two shots three seconds apart differ in the sky)
- [ ] User tries in the app: ⌘3, new project, columns, cards, drag, notes, Start agent, an agent editing a card over MCP
- [x] Archived projects and archived cards have a panel in the view with Restore
- [ ] If the view shows the server as not running while `curl http://127.0.0.1:4317/health` answers, Herdr's `fetch` is sending an `Origin` header and the guard in extras/kanban/src/http.mjs needs to allow it

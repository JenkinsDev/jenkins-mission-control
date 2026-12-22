# Herdr

## App files
`settings.json`, `keys.json` and `AGENTS.local.md` in `~/.config/herdr-app`
(or `$HERDR_APP_HOME`) are links into `extras/herdr-app/`. Herdr writes through the links (tested
with zoom in and reset). Herdr's own files in that folder are rewritten on
every start: don't track them.

- Herdr watches the folder and recreates a missing file with defaults at
  once. Never move one aside to replace it; `install.sh` swaps by atomic
  rename.
- Herdr's emergency key reset moves `keys.json` aside, link included. Run
  `./install.sh` afterwards to relink it.
- Our layouts (`extras/herdr-app/layouts/*.json`), themes
  (`extras/herdr-app/themes/*.json`) and mods (`extras/herdr-app/mods/<name>/`)
  are linked one by one into Herdr's `layouts/`, `themes/` and `mods/`, which
  also hold Herdr's own. Skillshare doesn't
  sync this folder. New ones need `./install.sh`.
- Herdr doesn't see edits behind a link. After saving a mod or layout, run
  `scripts/herdr-reload.sh`: it relinks our layouts (a layout reloads on a
  file event) and switches the shown layout away and back (mods restart).
- Check every mod with `herdr-app check <folder>`.

## Layouts and keys
- `inbox` and `workspace` are the redesign's two views
  (`features/herdr-redesign/`). `workspace` is a clone of Herdr's `main`
  with the `hd-bar` title bar on top. Its sidebar is one list: a card per
  space with that space's agents inside (`hd-side`), then usage. `main` is untouched.
- `inbox` has the title bar, then a left sidebar, 268 wide by default and
  resizable from 220 to 480 by dragging its edge, holding the usage meters as bars (`hd-usage`, scrolling on its
  own), and the `hd-inbox` lanes to its right.
- `workspace` shows a night sea picture behind its panes. The tab block's
  background is `mods/hd-tabs/sea.jpg`, which is dark at the left and shows
  the sea and sky at the right, the pane frames are transparent, and
  `terminal_opacity` is 0. With the pane gaps option on, panes are solid
  again and the picture is not shown.
- `kanban` is the project view: the title bar and the `hd-kanban` board,
  with no usage meters. See [kanban.md](kanban.md) for the server behind it.
- ⌘1 shows Inbox, ⌘2 Workspace, ⌘3 Kanban. ⌘⌥1–9 select tabs, ⌃1–9 spaces.
- Our dialogs (New, the kanban card, peek) close on Esc or a click on the
  dimmed area around them. None is opened with `modal: true`.
- ⌘N opens our New dialog (`hd-bar.new`), the same one as the New button in
  the title bar. On Linux it is Ctrl+Shift+N. Herdr's own `space.new` has no
  key now.
- Linux has its own keys file, `keys.linux.json`, because Cmd is the Super
  key there and the desktop takes it. It is Herdr's Linux keymap plus ours:
  Ctrl+Alt+1 shows Inbox, Ctrl+Alt+2 Workspace, Ctrl+Alt+3 Kanban.
  Tabs are Ctrl+1–9 and spaces Alt+1–9, as in Herdr. `install.sh` links the
  one for this machine as `keys.json`. A key change goes in both files.
- `ctrl-alt-shift-escape` always goes back to `main`.
- All three views use our `hd-indigo` theme (`themes/hd-indigo.json`): indigo
  surfaces, lilac for buttons and selection, aqua for working agents and usage
  meters. It sets the terminal colours and every panel colour. Picking another
  theme in Herdr's menu changes the shown layout's `theme`; set it back to
  `hd-indigo` in the layout file. `main` keeps Herdr's default look.

## Our mods
| Mod | What it is |
|---|---|
| `hd-bar` | Title bar on all three views: Inbox/Workspace/Kanban switch with the selected machine's waiting count, the [machine switch](#other-machines), Phone and New. Starts the kanban server when it isn't running |
| `hd-inbox` | Inbox: lead agents as state cards with their sub-agents, Reply/Peek/Open, ✕ with a confirm. The cards sit in four lanes side by side (Needs you, Finished, Working, Idle) that share the window's width, at least 360 each, and scroll sideways only when they don't fit. Each lane scrolls on its own and has a large count in its colour. Clicking a lane's header folds it to a 72 wide rail showing only the count, and each lane remembers this as `fold.<lane>` in `localStorage`; Idle starts folded. Dragging an open lane's right edge sets its width (280 to 900, saved as `width.<lane>`), and double-clicking the edge clears it so the lane shares the space again. Each card also lists that agent's pending [callouts](kanban.md#callouts), decisions first: click one to read it, then Answer or Close a decision, or Reply to a note or mark it read. An answer or reply is sent into the agent's chat and then recorded. An agent with an open decision sorts under Needs you and counts once. Callouts whose agent has closed go on one card named "From closed agents", where an answer is only recorded. `callouts.js` holds the rules and `api.js` is a copy of the fetch helper in `hd-kanban/api.js`. A decision that has options shows them as wrapping buttons in place of Answer, and clicking one selects it so Send sends its text as the answer while Other answer opens the text field. On a decision with `multiple`, each option has a check box and clicking toggles it; Send sends the chosen options joined with ", ", in the decision's order. |
| `hd-peek` | Our peek: a dialog with a bar (Next waiting, Open or Keep as tab, close) over the live terminal |
| `hd-new` | New dialog: pick a space or search folders, an installed agent and its model, first message, space name and colour. Claude Code offers Opus, Sonnet and Fable, Codex offers Luna, Sol and Astra, Antigravity offers Helium, Neon and Carbon, and OpenCode offers DeepSeek Flash. Each is the newest version that tool lists, found when the dialog opens: Claude Code's own aliases, Codex's `~/.codex/models_cache.json`, `agy models` (at High effort) and `opencode models`. The last answer is kept so the choices show at once. hc templates aren't offered, since they are delegates. Opens prefilled when given `folder` and `brief` props. With a `show` prop it switches to that view once the agent starts, which is how a start from a kanban card lands on the new tab in Workspace |
| `hd-kanban` | Kanban: projects as pills, columns as wells with a header bar that drags to reorder them, cards that drag between columns (the dragged card or column follows the pointer and an outlined slot shows where it lands), a card dialog (a strip of the sky on top, the card's title, description and notes on the left, with the description and notes shown as rendered Markdown and edited after a double click, notes only when you wrote them, its column, agent, Archive and Delete on the right), and an Archived panel. A switch on the right of the project row shows the same cards as Board, Priority (a column for each priority, where dragging a card changes its priority) or Dependencies (a map for each group of linked cards, with the first work on the left). The last two leave out finished cards. Priority and links are set in the card dialog, and priority also in a card's menu. `graph.js` works out the order and the maps. A Features button in the project row opens a popover of the project's [features](kanban.md) under Needs a look (Nothing left, then Stale with "No activity for N days"), Active (with the open count) and No cards yet. Its count is how many need a look. The popover also has New feature (folder name and title, showing the server's message when it refuses), Archive with a confirm on every row, and Archived with Restore. Picking a feature filters all three views to its cards, and a chip beside the button names it and clears the filter. A card shows a layers icon and how many features it is in, and clicking that lists them to filter by. The card dialog lists the card's features and changes them with Add to a feature, sending the whole list. A card with a [checklist](kanban.md#checklists-tags-and-history) shows its count, such as 2/5, and a chip for each of its tags, Needs verification and Decision, and search finds cards by those tag names. The card dialog has a Checklist section above Notes: a tick box toggles an item between open and done, a menu on the row has Skip, Reopen and Remove, and the row at the bottom adds a To-do, a Check or Your check on Enter. Below Notes, History lists what happened to the card, oldest first. The Checklist section is hidden when the server is older than schema 7. `items.js` holds the labels and the history wording. `features.js` holds the order, the state words and the filter, and `featurelist.js` draws the popover. Herdr starts the mod fresh on every layout switch, so it first draws the board it showed last (saved as `kanban.last` in its `localStorage`) and then asks the server for changes. A right click or a click with Alt held opens a floating menu for a card, a column or a project, and a column also has a three-dot button for it, and deletes ask in the same kind of popup. Behind the board is a night sky picture (`sky/night.jpg`) with an aurora: three transparent layers that Herdr fades and drifts with its native loops, since mods have no shaders. `scripts/make-aurora.py` draws the layers |
| `hd-pop` | The floating menu our mods share: a popup at the pointer that shows the items it is given, with an optional title and note for confirms, and reports the pick. `hd-kanban/menu.js` opens it |
| `hd-tabs` | Clone of Herdr's `sheet-tabs` that sits under `hd-bar`: no room left for the window buttons, a ring for working tabs, and our tab menu. It lists every tab and settles none |
| `hd-menu` | Clone of Herdr's `menu`. It is the same as Herdr's now that Settle is gone from the tab menu |
| `hd-side` | Clone of Herdr's `sheet-side`: spaces as cards with their agents nested inside, each agent under its own name, helpers under their lead; a still ring for working. It has no search field and no Spaces heading: the list of spaces starts at the top, and new spaces and agents come from the New dialog. A right click or Alt click on an agent or helper opens a menu with Open and Close, which asks first and then ends that terminal and every helper under it. It can't be folded or hidden: there is no fold button or shortcut, and the layout keeps it between 220 and 480 wide. It lists only the selected machine's spaces and agents, with no machine headings. Its footer holds Settings, and its `machines` popup is the menu the bar's machine switch opens |
| `hd-usage` | What's left on each plan, as horizontal bar rows in the Inbox and Workspace sidebars; meters are aqua, yellow at 30% left, red at 10% |

- A tab without a name shows its agent's live title, which the agent keeps up
  to date. A name set by hand replaces the title until it is cleared, so
  agents aren't asked to name their tabs. Claude Code, Codex and OpenCode set
  a title themselves. Antigravity sets none, so `scripts/set-agy-title.mjs`
  (run by `install.sh`) adds a `title` command to
  `~/.gemini/antigravity-cli/settings.json` that prints the conversation's
  title with `extras/agent-hooks/agy-title.mjs`. A title command you already
  have there is kept.
- Test a mod's logic with `node --test extras/herdr-app/mods/<mod>/test/`.
- Mods can't import each other's files: `hd-inbox/open.js` is a copy of
  `hd-peek/open.js`, and so is `hd-kanban/open.js`. `hd-bar/start.js` is a
  copy of `hd-kanban/start.js`. Keep each pair the same. `machine.js` is the same file in `hd-bar`,
  `hd-side`, `hd-inbox`, `hd-kanban`, `hd-usage`, `hd-peek` and `hd-new`, and
  `hd-inbox/remote.js` is a copy of `hd-kanban/remote.js`. To use the `hd-pop`
  menu from another mod, copy `hd-kanban/menu.js` into it. `hd-side/menu.js`
  is such a copy; keep the two the same.
- `hd-tabs`, `hd-menu` and `hd-side` are ours now; Herdr's updates to
  `sheet-tabs`, `menu` and `sheet-side` don't reach them.
- `hd-usage` runs `extras/herdr-usage/collect.mjs` every 5 minutes on the
  selected machine when it has it at `~/.local/share/jenkins-mission-control/...` (the
  link `install.sh` makes to the clone), else reads
  that machine's `~/.local/state/herdr/usage.json`. See
  `extras/herdr-usage/README.md` for the sources and the OpenCode Go key.

## Other machines
Herdr reaches other machines over ssh with `hc machine add`. david-desktop
was added with
`hc machine add --via 'tailscale ssh david@david-desktop' --name david-desktop`,
and `hc machine ls` lists what is added.

The button left of Phone in the bar picks the machine the views show. On
this computer it is only a monitor icon. On another machine it shows that
machine's name in the accent colour. Its menu lists the machines with
Offline beside one that can't be reached, then Add machine and Manage
machines. The choice is kept in shared state as `hd.machine` (the name, or
null for this computer) and read through each mod's `machine.js`. Going to a
space on another machine by other means, such as a notification, moves the
choice there too.

Everything on screen is the selected machine's: the Inbox's agents and
callouts, the Workspace's spaces and agents, the kanban board, the usage
bars, peek's Next waiting and the spaces New offers. New starts agents on
that machine. Each view reloads at once when the choice changes, and says
the machine is offline when it can't be reached. The kanban board and the
Inbox's callouts come from that machine's kanban server, reached as
[kanban.md](kanban.md#server) describes. The kanban mod's remembered project
and saved board are kept per machine (`kanban.project@<name>`).

## hc templates
`extras/hc-templates/` holds delegate roles. `deepseek-flash` runs OpenCode
on DeepSeek V4.1 Flash. Interactive OpenCode has no `--model` flag and the
shared OpenCode service ignores `OPENCODE_CONFIG_CONTENT`, so the template
pins the model with that variable plus `opencode --standalone` (a private
server per delegate). It calls `~/.opencode/bin/opencode` by full path, because
that folder may be missing from the PATH hc gives delegates. The same variable sets `permission.question` to
`deny`, which removes OpenCode's question tool, so a delegate reports its
questions to its lead instead of waiting on a menu. OpenCode 2.5 has no
plugin hook for tool calls, so this can't be redirected the way the other
harnesses' question tools are. `opus` runs Claude Code with `--model opus` for work
that needs judgement. `sonnet` runs it with `--model sonnet` for smaller
fixes and test runs. `gemini-neon`, `gemini-helium` and `gemini-carbon`
run Antigravity (`agy --model gemini-helium-high` and `agy --model gemini-4-<name>-high`).
`gemini-hydrogen` is still kept for older Hydrogen runs, though `gemini-helium`
replaces it as the fast everyday pick. All of them carry the same standing
rules for a delegate. [delegate-models.md](delegate-models.md)
says when to pick which.

`opus` and `sonnet` start at medium effort (`--effort medium`). `hc run` can't
pass another level to a template: extra arguments become part of the task, and
the caller's environment isn't forwarded. Change it in the running delegate
with `Shift+Up` or `Shift+Down`, or from its lead with
`hc keys <name> shift+up`. That overrides the template for that session only,
from the next message on.

Antigravity asks whether to trust a folder the first time it opens there, and
the first message isn't sent until someone answers. Its sandbox also stops
`hc`, so these templates pass `--settings` with a `command(hc)` allow rule,
which lets a delegate run any `hc` command without asking. That flag lasts
for one session. A `command(hc)` rule saved in
`~/.gemini/antigravity-cli/settings.json` covers every session. Herdr shows
these delegates as blocked (auth) for a moment while Antigravity signs in.

## Terminal Herdr
The terminal app (`herdr`) and its agent integrations are not used. Its
integrations only act when `HERDR_ENV=1`, which the desktop app never sets;
they were uninstalled with `herdr integration uninstall <agent>`.

# Machine switch in the Herdr bar

## Now
Built and checked (cards MC-76 to MC-81). david-desktop is added over
tailscale ssh and its kanban answers through Herdr's exec. Left: David
checks the look and the switching in the app, then the desktop's clone is
updated.

## Goal
David runs Herdr on this MacBook and on david-desktop (Linux). He wants to
see and work with the desktop's inbox, workspace and kanban board from the
MacBook without switching computers. A dropdown next to Phone in the Herdr
bar picks the machine, and the three views then show that machine.

## Approach
Herdr already connects other machines over ssh (`hc machine add`). Once
david-desktop is added, its spaces, tabs and agents appear in Herdr next to
this computer's, with ids that start with the machine name. So most of this
is choosing and filtering.

- **The choice.** The selected machine lives in shared state under
  `hd.machine`, holding the machine name, or null for this computer. Every
  mod reads it, so all windows and views follow it. A name that is no longer
  among Herdr's machines counts as this computer.
- **Picking a machine** selects that machine's last active space, or makes a
  new space there when it has none, the way the sidebar's machine menu does
  today. The New dialog already starts agents on the active space's machine,
  so New, and starting an agent from a kanban card, follow the choice.
- **Workspace.** The spaces list and the agents list in `hd-side` show only
  the selected machine. The sidebar footer loses its machine button, since
  the bar replaces it.
- **Inbox.** Lead agents are filtered to the selected machine, and callouts
  come from that machine's kanban server. The waiting count on the Inbox tab
  in the bar counts the selected machine.
- **Kanban.** Each machine's kanban server listens on 127.0.0.1:4317 only.
  For another machine, `request()` in `hd-kanban/api.js` and
  `hd-inbox/api.js` runs `curl` there with Herdr's
  `exec("curl", args, {on: machine})`, through the ssh link Herdr already
  holds. This computer keeps using `fetch`. Spec:
  [notes/kanban-routing.md](notes/kanban-routing.md).
- **Offline.** When the selected machine is unreachable, each view says so
  and keeps polling, and the views come back when it reconnects.

## Decisions
- **Through hc's ssh link, not the bridge** (decision #266). It needs no new
  auth and no contract change. Pairing the desktop with the other bridge was
  rejected: it needs a stored token and Tailscale, and a bridge contract
  change, because mods can't send an auth header on a WebSocket.
- **Quiet until you're away** (round 1, variant 4). On this computer the
  control is only the monitor icon and a chevron. On another machine it
  shows the server icon, the machine's name and a chevron in the accent
  colour on a faint accent fill, so it's clear the views show somewhere
  else. The menu lists the machines with a check on the selected one and
  "Offline" beside an unreachable one, then Add machine and Manage
  machines.
- **The bar replaces the sidebar's machine menu**, so there is one place to
  switch.
- **Only the selected machine, everywhere** (David, 2026-12-21). No machine
  headings or per-machine menus in the Workspace sidebar. The usage bars,
  peek's Next waiting and the New dialog follow the choice too.
- **The desktop is added with** `hc machine add --via 'tailscale ssh
  <user>@<host>' --name david-desktop` (David, 2026-12-21).

## Scope
In: the bar dropdown, the `hd.machine` choice, filters in `hd-side` and
`hd-inbox`, kanban and callout routing in both api.js files, the offline
state, adding david-desktop, and updating `~/Code/jenkins-mission-control`
on david-desktop when done.

Out: the phone. It already switches between machines through each bridge,
so this is the desktop catching up, and the phone needs no change. Out as
well: showing two machines at once.

## Docs
- `docs/setup/herdr.md`: adding a machine and the machine switch.
- `docs/setup/kanban.md`: how Herdr reaches another machine's kanban server.

## Status
IN PROGRESS

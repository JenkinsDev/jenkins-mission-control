# Mission Control on the phone

## Goal
Use everything we built on the desktop (Inbox, agents, Kanban, New, Spaces,
Usage) from an Android phone, across several machines, over Tailscale. The
existing Herdr phone apps have none of our features and can't be customised.

## Approach
- **Bridge** (`extras/bridge/`): a small Node server on every machine. It
  talks to herdr-core (`hc`), reads agent transcripts, and passes on kanban and
  usage. It listens on localhost, and `tailscale serve` gives the tailnet
  HTTPS.
- **App** (`extras/mobile/`): React Native with Expo, Android first. It
  connects to each bridge directly and merges them on the phone.
- **Chat over the terminal**: the agent's terminal is the only session. The
  bridge reads the transcript and shows it as a chat. Replies are typed into
  the terminal. The terminal is one tap away.

The interfaces between the parts are in [docs/contracts/mobile.md](../../docs/contracts/mobile.md).
What we learned from T3 Code is in [notes/t3code.md](notes/t3code.md).

### Order
1. Bridge, transcript readers, the app's data layer, and a test app with the
   native terminal and message box. Design rounds with the user run alongside.
2. Screens in the chosen design: pairing, Inbox, Agent.
3. Notifications.
4. Kanban and New.
5. Spaces, Usage, polish, install and docs.

## Decisions
- **Native app** (user's choice). Rejected: an installable web app, because
  Android keyboards are unreliable in web terminals.
- **React Native with Expo.** T3 Code's terminal and message box are Expo
  modules we can reuse, and our kanban logic is JavaScript. Rejected: plain
  Kotlin, and forking T3's app, whose chat needs T3 to start the agents.
- **The phone connects to every machine itself.** Rejected: one machine as a
  hub, because everything would stop when it sleeps.
- **A bridge lists only its own machine's terminals**, so a machine that is
  also added with `hc machine add` doesn't show up twice.
- **Permission prompts show the live terminal.** Guessing them from screen
  text could approve the wrong thing.
- **One shared Kanban board on the main Mac.** Proposed, and the user
  approved the proposal as a whole. Other machines reach it through their
  bridges. It is unavailable while that Mac is off.
- **Two locks on the bridge**: the user's own Tailscale login, and a token
  from pairing. Anyone past both has a shell on the machine.
- **Notifications carry no content.** Firebase wakes the phone, which fetches
  the details over Tailscale. Approved on 2026-12-21; the plan is in
  [../phone-notifications/PLAN.md](../phone-notifications/PLAN.md).

- **Look: Valley.** The night valley picture fills the screen behind dark
  panels, and the last lines of the live terminal sit above the message box.
  The user picked it from four directions in round 1. Rejected: Horizon
  (picture only at the top), Focus (large cards to answer from the Inbox) and
  Messages (a messaging-app list). Mocks are in `design/`; round 2 covers
  every screen and round 3 replaces its New screen. The user approved the
  direction on 2026-12-16.
- **New asks for the machine first.** Spaces, folders and agents appear only
  after a machine is picked, and load from that machine. Changing it clears
  those choices and keeps the typed message. Offline machines can't be picked.
  The user asked for this in round 2; mock in `design/mobile-r3.html`.
- **Questions use the live terminal and big keys**, like permission prompts.
  Buttons made from the question (mock 4) would need a Claude hook of our own,
  because the question isn't in the transcript until it is answered.
- **Pairing starts on the desktop**, in a stacked "Pair a phone" window opened from
  the title bar (`design/pair-r1.html`, number 2, chosen 2026-12-16). Every opening
  makes a new random code and closing the window cancels it. The window runs bridge
  commands on the machine; there is no network route that makes a code.

## Scope
In: Android, one user, several machines, every current desktop feature.
Out: iOS, other users, access without Tailscale, agents started outside Herdr.

## Docs
New `docs/setup/mobile.md`. Changes to `docs/INDEX.md`,
`docs/setup/overview.md`, `docs/setup/new-machine.md`, `README.md`.

## Status
IN PROGRESS

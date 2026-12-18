# Phone backgrounds

## Now
Both cards are built, and the tests and type check pass. Nothing has run on a
phone yet. Next: the user tries it on the phone, then close-out.

## Goal
The phone's aurora sets the mood of the app but says nothing about the
agents. The user wants a choice of five backgrounds, and wants every one of
them to show what the agents are doing at a glance: each state's share of the
agents becomes its share of the light, so a screen that turns mostly rose
means most agents are waiting on you. Each background also answers touch,
scrolling and page swipes.

## Approach
- **One shader per background**, in SkSL, sharing the noise, the fade at the
  bottom and the state colouring. They replace the single shader in
  `extras/mobile/src/ui/Aurora.tsx`, which keeps its canvas, its frame
  callback and its scroll and page inputs.
- **State colouring**: the app counts the agents in each state from the data
  Home already builds (`screens/home/model.ts`). The shares are eased on the
  UI thread so the edges between colours slide when a count changes. With no
  agents the light turns grey and nearly still. More running agents make it
  move faster, and the share that needs you sets the strength of a slow pulse
  at the top. Speed comes from time added up at the current energy, never
  from total time times speed, which makes the pattern jump when the speed
  changes.
- **Touch**: the background sits under every screen and takes no touches.
  A capture handler at the root records where a finger is and whether it
  moved, and always lets the touch through to the screen above.
- **Lanterns** gets one light per agent, up to 8, placed and coloured on the
  UI thread.
- **Settings**: a new stack screen, like Machines, with a Background section.
  The choice is stored on the phone with the app's storage
  (`core/storage.ts`) and applies at once.

## Decisions
- **Phone only.** The desktop board's sky (`extras/herdr-app/mods/hd-kanban/sky.js`)
  is a picture with fading layers because Herdr mods can't run shaders, so it
  can't offer these. The AGENTS.md rule allows a one-sided feature when the
  plan says so.
- **Wake is the default.** It is today's aurora with touch added, so nothing
  changes for the user until they pick another.
- **Settings opens from Home** (decision #127). That question wrongly said
  Home had Machines and New agent icons; they are on the old Inbox screen.
  Decision #131 put a gear at the right of the "Agents" title.
- **The picker is a carousel** of live preview cards under a Background
  label, with no key of state colours (layout 4 of settings-r1). The card in
  the middle is used at once.
- **The light uses Home's four states and colours**: Needs you, Stalled, To
  read and Running, from `rd` in `ui/tokens.ts`. Rose on the screen then means
  the same as rose in the list. The round 2 mock used three states and colours
  of its own, which was a slip.
- **Agents on every paired machine count.** A machine that's offline drops
  out of the counts until it's back. The machine picked on Home doesn't
  change the light.
- **The rose accent of today's aurora goes.** Rose means an agent needs you,
  so it can't also be decoration.

## Open questions
None.

## Scope
In: the five backgrounds, state colouring, touch, the Settings screen with the
picker, the stored choice.
Out: the desktop sky, other settings, per-machine backgrounds.

## Docs
- [docs/phone-backgrounds.md](../../docs/phone-backgrounds.md) (new,
  registered in `docs/INDEX.md`).

## Status
IN PROGRESS

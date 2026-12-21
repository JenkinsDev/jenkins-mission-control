# Phone redesign TODO

## Design
- [x] Round 1: four looks for the card list (`design/phone-ui-r1.html`), rejected
- [x] Round 2: four ways to move around (`design/phone-ui-r2.html`), rejected
- [x] Grill the brief (`notes/brief.md`)
- [x] Screenshots of the current app (`design/current/`, findings in `notes/brief.md`)
- [x] Round 3 mocks from the brief (`design/phone-ui-r3.html`)
- [x] Round 4: round 3 refined (`design/phone-ui-r4.html`)
- [x] Feedback on rounds 3 and 4 in `notes/brief.md`
- [x] Round 5: fresh concepts with answering in place (`design/phone-ui-r5.html`), Dock liked
- [x] Projects dropped; spaces stay spaces, and the desktop decision is back to "not a project" (`features/herdr-redesign/PLAN.md`)
- [x] What stalled can mean in practice (`notes/stalled.md`)
- [x] Round 6: Dock refined, with spaces, plus full-screen chat and terminal mode (`design/phone-ui-r6.html`)
- [x] Round 7: four layouts each for the needs-you card and the space card, plus four WebGL backgrounds (`design/phone-ui-r7.html`)
- [x] Card for an agent waiting on you: D, the space band (round 7)
- [x] Round 8: four calmer space layouts and three Aurora tunings without touch (`design/phone-ui-r8.html`)
- [x] Round 9: condensed spaces over Aurora 3, and three Aurora 3 tunings (`design/phone-ui-r9.html`)
- [x] Round history and the design so far written down (`notes/rounds.md`, PLAN.md)
- [x] Round 10: spaces on cards (grid, rows, tiles) as full home screens, with four legend positions (`design/phone-ui-r10.html`)
- [x] Spaces layout and legend position picked: rows on a card, legend under each card
- [ ] Round 11: rows on a card with nothing beside a title (`design/phone-ui-r11.html`)
- [ ] Aurora 3 final
- [ ] Direction picked
- [x] Round 12: the top of home on solid surfaces (`design/phone-ui-r12.html`), none picked, rings best
- [x] Round 13: rings with a real maximum (`design/phone-ui-r13.html`), not loved
- [x] Round 14: the orb bar as the summary, orbs jump to sections (`design/phone-ui-r14.html`), big orbs that shrink picked
- [x] Round 15: the orb card shrinks into the bar with the scroll (`design/phone-ui-r15.html`)
- [x] Round 16: even padding in the big orb card
- [x] Round 16: a Running section on home, listing every running agent and tab; the Running orb jumps there
- [x] Round 16: spaces move to their own view, reached sideways like a slider, not a tab bar
- [x] Round 16: a way to start a new agent or a new space from anywhere
- [x] Round 16: kanban back in the design (`design/phone-ui-r16.html`)
- [ ] Round 17: no big page titles on the side pages
- [ ] Round 17: swiping between pages moves only the content; the background stays
- [ ] Round 17: a new look for spaces
- [ ] Round 17: less rounding everywhere
- [ ] Round 17: no "New space" inside a machine; starting a space lives in the + sheet only
- [ ] Round 17: the Spaces page becomes Environments: each machine with its spaces and its usage
- [x] What the real data has, written down (`notes/real-data.md`)
- [x] Round 18: rebuild the mock data from real data only (machine names, accounts, limits, titles; no tab grouping)
- [x] Round 18: kanban redesigned from the real board (`design/phone-ui-r18.html`)
- [ ] Round 19: a clear divider between agents inside a space
- [ ] Round 19: less empty space at the top of every page
- [ ] Round 19: a smaller orb card by default
- [ ] Round 19: Home sections clearly separated and labelled, so you know where you are while scrolling
- [ ] Round 19: better kanban boards; boards chosen from a picker filtered by environment, not all listed at the top
- [x] Round 20: pick how Home sections separate (picked B, big names)
- [x] Round 21: big names carried to Environments and Kanban (Home and Environments accepted)
- [x] Round 22: Kanban arrangements (none picked; columns should swipe)
- [x] Round 23: Kanban with side-by-side columns, search and a board menu; side pages without the top label
- [x] Round 24: search as an icon that opens full screen; nothing over the top of Environments
- [x] Round 25: usage folded into a Usage row per machine; orbs spaced evenly
- [ ] Round 26: Spaces as a row like Usage; first callouts design (Home, Environments, sheet)
- [x] Decision options as data: contract and callouts TODO written (features/callouts/TODO.md)
- [x] Round 27: decision options from the `options` field
- [x] Round 28: live callouts with options, answering matched to the desktop
- [x] Round 29: no Kanban share bar; one card per item for easy scanning

## Build, phase 1 (spec: notes/build.md; kanban cards MC-30 to MC-40)
- [x] React Native Skia added for the Aurora background
- [x] Kanban store lists every machine's board and calls one by name (`requestOn`), with a test
- [x] Tokens from the mock in `src/ui/tokens.ts`; measuring tool `tools/measure.py`
- [x] Shell: three pages, dock, + sheet, Aurora (delegate rd-shell; reviewed; dock lifted above the system bar)
- [x] Home, callouts store and callout views; error split out as stalled (rd-home; reviewed; one top fade only, under the orb card)
- [x] Environments page (rd-environments; reviewed, 7 tests pass)
- [x] Kanban page: columns, machine menu, search, card sheet (rd-kanban; reviewed, 29 kanban tests pass; dock hides under sheets)
- [x] Desktop: Kanban search in hd-kanban (rd-desktop; reviewed, 5 tests pass)
- [x] Aurora: sin-free noise hash (phone GPUs broke the old one into streaks) and drawn at one pixel per dp so it keeps up; mock r29 uses the same hash
- [x] Device fixes round 1 (from the user's phone): shader clock no longer resets on page change; Kanban columns swipe (page pager off on Kanban); Environments sections measure and animate open; Kanban menus pop in over a dimmed board; card, callout and + sheets drag down by their handle and clear the nav bar; all pages sit below the status bar (Home's top fade still runs under it)
- [x] Home top, from the phone: no section name under the shrunk pill, no labels under the orbs, big orb card 66 dp with the orbs centred, corners at half the height in both states, top fade shorter and lighter (the app now differs from mock r29 here)
- [x] Page tops: the mock's ~30 dp status bar space removed now the real status bar is added; Home's orb card is a compact 280 dp card centred, not full width
- [x] Sheets draw edge to edge: SheetHost at the root of the pages, SheetPortal used by the card sheet, the callout sheet and the shared Sheet (columns, archived, projects)
- [x] Kanban menus and their dim draw in the full-screen layer too
- [x] Aurora: drifts 0.18 shader units per page while swiping; smoother noise (quintic blend, each octave rotated) to remove ridges, in the mock too; drawn at 1.5 pixels per dp
- [x] Cards open as a full-screen overlay (`CardOverlay.tsx`, replacing the card sheet): column and priority, agent row opens the agent and the card stays under it, waiting on and holds up, full description, every note with a box to add one, edit title and description, archive and delete from the ⋯ menu; pull the top bar down or Back to close. Archived cards still open the old card screen
- [x] Environments scrolls under the status bar (its list carries the inset, as Home does)
- [x] One shared sheet: `ui/Sheet.tsx` rebuilt in the redesign look and motion (spring slide, drag handle, animated close, keyboard lift). The callout sheet and the + sheet use it; every older sheet gets it through the same component. Their insides still use the older row styles
- [x] Callouts: the phone asks each online machine every 30 seconds (decision #30), `CALLOUT_POLL_MS` in `core/callouts.ts`
- [x] Kanban search draws in the full-screen layer, edge to edge
- [x] Card overlay notes as a timeline (`NoteTimeline.tsx`): age beside the track, a dot per note, the note in a card beside it, ending at Card created; ⋯ on a note to edit or delete it
- [x] Kanban column names sit on top of their own lane and scroll with the cards, so many columns run off the edge instead of squashing
- [x] Aurora: still, finer grain on whole canvas pixels (was re-rolled each frame and patterned); drift runs round a large circle so its coordinates stay small however long the app is open; same in the mock
- [x] Kanban menus: 48 dp rows, dividers between machines, the board list scrolls
- [x] Editing a note opens the shared sheet (`NoteEditSheet`) instead of editing in place
- [ ] Check on the phone: pulling right from Kanban's first column still reaches Environments now the columns take the swipe
- [ ] Callouts refresh live: the kanban server doesn't raise rev on callout changes (decision posted)
- [ ] Review every diff against the mock; full type check and tests
- [x] Links in callouts and questions (phone, by rd-home; desktop Inbox not checked yet): markdown links, file paths and local html links open the File or Web screen like in the chat (asked mid-build; sent to rd-home); check the desktop Inbox does the same
- [ ] Decide on the old Inbox, Spaces and Usage screens
- [x] Docs: phone app pages and the callouts path through kanban.request (`docs/phone-app.md`, MC-38)
- [ ] User checks it on the phone after a native rebuild (Skia)
- [ ] Callouts: the states round 26 doesn't show (five open from one agent, question plus decisions, offline queue, block in the chat)
- [ ] Callouts round: decisions and notes in all the states in `notes/callouts.md`
- [ ] Agree the shader dependency (React Native Skia or expo-gl)

## Phase 1: new look and one-screen home
- [ ] Plan both sides (docs: docs/contracts/mobile.md if the errored state changes it)

## Phase 2: stalled detection
- [ ] Settle the open questions in `notes/stalled.md`
- [ ] Bridge marks errored, interrupted and hung agents (docs: docs/contracts/mobile.md)

## Phase 3: management
- [ ] Create and close spaces, organise tabs, machine health, bulk cleanup

## Agent chat (phone only; desktop restyle is a gap in features/mobile/TODO.md)
Agreed 2026-12-17: fresh look from a design round, and much smoother but correct. Janky today: scrolling back, while it streams, opening a chat, keyboard and composer. FlashList v2 is approved if measuring shows the list is the cause.
- [x] Design round r30: four directions (design/phone-ui-r30.html)
- [x] User picks a direction: Turn cards (decision #45)
- [x] Turns grouped in `entries.ts` (head row, card rows, closing row), with tests
- [x] Turn cards look: user bubbles, card rows, tool rows edge to edge with status marks, question card, outbox bubble, header (`ChatHeader.tsx`), glow (`ChatGlow.tsx`), composer
- [x] Speed without a new library: scroll following and header hiding on the UI thread (Reanimated scroll handler), rows compare what they draw so unchanged rows don't re-render, parsed markdown cached, the keyboard lift animated frame by frame (`useAnimatedKeyboard`)
- [x] Still laggy on the phone, worst in Codex chats: the list is now FlashList 2.3 (pure JS, no rebuild), top to bottom, starting at the bottom, rows recycled by type
- [ ] On the phone: check scrolling in a long Codex chat, following while it streams, and loading older messages
- [ ] Restyle what's still old in the chat dock: the open-question panel (`OpenQuestion`, `ChoicePanel`), the terminal strip and prompt keys
- [ ] Tests for following the newest only at the bottom, loading older without a jump, and the outbox

## Agents page (was Home)
- [x] Renamed Home to Agents in the dock
- [x] Design round r31: Agents laid out like Kanban, three directions (design/phone-ui-r31.html)
- [x] User picks a direction: Colour bar as tabs (decision #53)
- [x] Build it: lanes for Needs you, Stalled, To read and Running that swipe sideways, each scrolling on its own (MC-41; the pager is off on Agents, a left pull from Running goes to Environments)
- [ ] On the phone: swipe the lanes, tap bar segments, pull left from Running, check the Aurora dims as a lane scrolls

## Web and file screens
- [x] Web and file screens in the redesign look: ChatHeader-style header, rd colours and Geist (MC-42)
- [ ] On the phone: open a link and a file from a chat, check the header, loading, errors and Reload

## + sheet
- [x] New agent and New card as forms inside the + sheet, folder search and notices in the sheet look (MC-43)
- [ ] Decision #58: delete the unused old New agent screen, its pickers and NewCardSheet
- [ ] On the phone: start an agent from +, Find a folder, add a card, Back from each form

## Voice input
- [x] Mic button in the agent chat composer, live speech to text with expo-speech-recognition (MC-45); an older build shows "needs the latest app build"
- [ ] Native rebuild, then on the phone: dictate, stop, edit, send; refuse the permission once

## New space
- [x] space.create in the contract and bridge, with tests; New space form in the + sheet (MC-44)
- [ ] Restart the bridge, then on the phone: make a space with a name and a folder, check it shows in Herdr with that name

## Callouts page and icon dock
- [x] Design round r32: a Callouts page of its own, and icons in the dock (design/phone-ui-r32.html)
- [x] User picks a direction: Lanes (decision #64)
- [x] Build: Callouts page with lanes, icon dock with badge, Agents without callouts (MC-46)
- [ ] On the phone: dock icons and pill, badge, answer a decision inline, edge pulls between all four pages

## Machines
- [x] New machine in the + sheet; Add a machine and Manage machines on Environments; Pair, first run and Machines screens restyled (MC-47)
- [ ] Confirm dialog (src/ui/Confirm.tsx) still uses the old kit
- [ ] On the phone: pair from +, scan and type the code, rename and remove a machine

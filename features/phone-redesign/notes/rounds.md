# Design rounds

Every round of mocks, what it tried, what David said, and what carries
forward. The mocks are in `../design/`. What is decided so far is listed in
[../PLAN.md](../PLAN.md) under "Design so far". This page is the history
behind it.

| Round | File | Tried | Verdict |
| --- | --- | --- | --- |
| 1 | `phone-ui-r1.html` | Four skins on the existing card list, plus Spaces | Rejected: read as generated |
| 2 | `phone-ui-r2.html` | Four ways to move: swipe queue, full-screen spaces, thumb scrubber, map | Rejected |
| 3 | `phone-ui-r3.html` | One screen from the grilled brief: Aura rings, Readout tiles, Tide fleet | Closer |
| 4 | `phone-ui-r4.html` | Round 3 plus activity lines, machine strip, project-coloured background, status bar on scroll | Activity lines rejected |
| 5 | `phone-ui-r5.html` | Answering in place: Dock, Focus, Thread | **Dock picked** |
| 6 | `phone-ui-r6.html` | Dock with three space layouts; chat full screen and terminal | **Spaces by machine picked** |
| 7 | `phone-ui-r7.html` | Four waiting-card layouts, four space cards, four WebGL backgrounds | **Waiting card D, Aurora picked** |
| 8 | `phone-ui-r8.html` | Calmer spaces, three Aurora tunings without touch | **Aurora 3 closest** |
| 9 | `phone-ui-r9.html` | Condensed spaces over Aurora 3, three Aurora 3 tunings | **Spaces C and D liked, on cards** |
| 10 | `phone-ui-r10.html` | C and D merged on cards, legend positions, full home screens | **Rows on a card, legend under each card** |
| 11 | `phone-ui-r11.html` | Rows on a card with nothing beside a title, three ways to show an agent's details | Better; agent row not picked yet |
| 12 | `phone-ui-r12.html` | The top of home on solid surfaces: rings on a card, count tiles, and a Next up card that walks you through what's blocking | None; rings best |
| 13 | `phone-ui-r13.html` | Rings with a real maximum: the whole fleet, close your rings, one ring per machine | Not loved |
| 14 | `phone-ui-r14.html` | No big summary: the orb bar is the summary, and tapping an orb jumps to its section | **Big orbs that shrink picked** |
| 15 | `phone-ui-r15.html` | The big orb card shrinks into the bar, tied to the scroll | Liked; layout changes asked |
| 16 | `phone-ui-r16.html` | Home of what's active, with Spaces and Kanban as pages you swipe to, and a start button | Better |
| 17 | `phone-ui-r17.html` | Environments page with usage, a new look for spaces, less rounding, background fixed while swiping | Invented data; kanban rejected |
| 18 | `phone-ui-r18.html` | Rounds 16 and 17 rebuilt on real data only, kanban from the real boards | Closer; refinements asked |
| 19 | `phone-ui-r19.html` | Dividers, tighter tops, smaller orb card, sticky section headers, board picker by environment | Sections blend; looks like Bootstrap |
| 20 | `phone-ui-r20.html` | Four ways to separate Home sections: tinted surfaces, big names, colour rail, solid bands | B picked |
| 21 | `phone-ui-r21.html` | Big names on every page: Home sections, machines on Environments, the board on Kanban | Home and Environments good; Kanban ugly |
| 22 | `phone-ui-r22.html` | Four Kanban arrangements in the Home style, with a card sheet | None; columns should swipe |
| 23 | `phone-ui-r23.html` | Kanban with the real columns side by side, search, a board menu; no top label on side pages | Better; search should be an icon; no bar on Environments |
| 24 | `phone-ui-r24.html` | Search as an icon that opens full screen; nothing covers the top of Environments | Getting there |
| 25 | `phone-ui-r25.html` | Usage folded into one row per machine; orbs spaced evenly | Accepted; Spaces should be a row too |
| 26 | `phone-ui-r26.html` | Callouts on Home, Environments and a sheet, from the 15 real callouts; Spaces as a row | Options should be data |
| 27 | `phone-ui-r27.html` | Decision options from the callout's `options` field; Answer button when there are none | Superseded by the live build |
| 28 | `phone-ui-r28.html` | Live callouts with options; answering matched to the desktop Inbox | Kanban bar unneeded; hard to scan |
| 29 | `phone-ui-r29.html` | No Kanban share bar; one card per item on Kanban, agent and callout tiles on Environments | Waiting |

The current app's screens are in `../design/current/`.

## Round 1
Four looks: night glass, signal, tiles and mission board. All four kept
the same skeleton, a dark background with a list of translucent rounded
cards, pill chips, status dots and a five-icon tab bar, so they read as
four skins of one template.

## Round 2
Four ways to move around instead of four looks: swipe through a queue of
questions, full-screen spaces you swipe between, a thumb scrubber that
re-scopes the list, and a zoomable map of machines. None of them was it.
After this round we grilled the brief, and the screenshots of the current
app were taken.

## Round 3
The first round from the grilled brief: one screen with no tab bar, a
summary at the top, then needs you, stalled, to read and projects, with a
floating Start button and a background that warms when something needs
you. The summaries were Aura (rings), Readout (number tiles) and Tide
(every agent as a tile).

Said: closer, keep going.

## Round 4
Round 3 plus four additions: an activity line on every agent, a machine
strip with a health sheet, a background in the colour of the project that
needs you, and a compact bar that slides down once you scroll.

Said: drop the activity lines. Aura's rings are good but take too much
room. A status bar arriving on scroll is good, but this one was badly
designed. Most questions are sets of single or multiple choice questions
or free replies, so swipe to allow is wrong.

## Round 5
Three concepts that answer questions in place, matching what the bridge
really sends: question sets with descriptions and an "Other" answer,
command approvals, and free replies.
- **Dock**: four small rings in a row. They shrink into a pill of the same
  rings at the top when you scroll. Question cards open in place.
- Focus: one question at a time in a pager.
- Thread: agents ask like messages, and options are quick replies.

Said: Dock, but better. Keep spaces as spaces, not projects. Stalled is
worth doing if it can be done right, and it isn't the same as idle.

## Round 6
Dock with three space layouts (cards, a rail of tiles, grouped by machine).
Stalled became three kinds: errored, interrupted and hung. The chat sheet
gained full screen and terminal mode.

Said: the needs-you card's top (space, tab and machine badges, then the
agent) is useful information badly laid out, open or closed. The question
and options are fine. Spaces by machine is right, but the cards squash
titles, and statuses on the same row take too much room. Chat must also
open fully and go to terminal mode. The background should be WebGL,
reacting and playful.

## Round 7
A component sheet: four layouts for the waiting card, four space cards,
and four WebGL backgrounds (Aurora, Blobs, Ripples, Mesh) reacting to state
and touch.

Said: **waiting card D**, a band in the space's colour with space, tab,
machine and age, then the agent, then the question. All space cards are
too busy. **Aurora**, but without touch or hover.

## Round 8
Calmer spaces (quiet list, headings, chips, in words) under card D, and
three Aurora tunings with no touch: as before, curtains, and one that
moves and dims as you scroll.

Said: **Aurora 3**, the one that scrolls, is closest but not done. Spaces
still say too much in words. They should be condensed, quick to scroll and
quick to read.

## Round 9
Spaces with symbols instead of words, each over a live Aurora 3: dot rows,
program tokens, an icon grid with badges, and numbers only with a legend.
Also three Aurora 3 tunings: as it was, two layers, softer and wider.

Said: **C (icon grid) and D (numbers)**, but on cards. Content floating
straight on the background gets noisy to read. The legend is good, but it
may be in the wrong place. Everything must stay legible. No pick between
the Aurora 3 tunings yet.

## Round 10
C and D merged, every section on solid cards, and three places for the
legend, shown as full home screens over Aurora 3.

Said: **B, rows on a card**, with **the legend under each machine card**.
Counts beside a space's name and times like "40m" beside an agent's name
make it hard to read: on a phone those rows wrap and fall apart. Titles get
their own line, and details go on the line under them.

## Round 11
Rows on a card with the legend under each card, and the title rule applied
everywhere: space names, agent names, the waiting card's band, the stalled
rows and the machine headers. Three phones try three ways to show an
agent's details under its name.

Said: better. The rings and the top cards float on the background, and
they may blend into it. The point of the app is to push David to build
better software faster from his phone, so he isn't stuck at the computer.

## Round 12
The top of the home screen, on solid surfaces, in three versions: the rings
on a card, four count tiles that jump to their section, and a Next up card
with a button that walks through everything waiting, one at a time, until
it's clear. The background is darker under the content, so it only shows
around the top.

Said: none of them. The rings are the best of the three, but a ring means
nothing without a maximum. Round 12's rings filled to each count out of
every agent, which reads as noise.

## Round 13
Rings where the full circle means something, each on a solid card and
labelled with its maximum: one ring for the whole fleet split by state,
three rings to close (unblocked today, working, read), and one ring per
machine.

Said: still not loved. Tapping an orb in the small status bar should take
you to that section.

## Round 14
Five rounds on the summary (3, 4, 10, 12, 13) haven't landed, while the
small bar of orbs has been liked since round 4. So the orbs become the
summary: pinned at the top from the start, big orbs that shrink into the
bar as you scroll, or a bar at the bottom within thumb reach. Tapping an
orb jumps to its section, and the orb for the section you're in lights up.
The To read section, in the plan since round 3 but missing from the mocks
since round 10, is back.

Said: **big orbs that shrink into the small bar**. The small orbs don't
need labels, because the big ones already said what they are. The change
should follow the scroll and the orbs should shrink into place, with no
fading out and back in.

## Round 15
One phone. The big orb card is the bar: as you scroll, the card shrinks
into the pill at the top and each orb shrinks and moves into its place,
frame by frame with the scroll. The labels shrink away with it.

Said (after a class-name bug that pinned the phone over the page was
fixed): the bottom padding of the big orb card is larger than the top.
Running jumping to Spaces is wrong, because getting to spaces means
scrolling all the way down. Home should list every tab and agent that's
running. There needs to be a way to start a new space or agent. Spaces
should be a separate view, reached like a slider and not like a tab. And
kanban has been left out of the design.

## Round 16
Home keeps the orb card and lists Needs you, Stalled, To read and Running,
so every orb jumps to a section on the same page. Spaces and Kanban are
pages to the right of Home that you swipe to, with a small page indicator
at the bottom. A round start button next to it opens a sheet to start a
new agent, a new space or a new card. The orb card's padding is even.

Said: getting better. The big page titles on the side pages are unwanted.
Swiping between pages should move only the content while the background
stays. The space cards don't work. Everything is too rounded. A "New
space" row inside each machine is wrong; starting things belongs in the +
button. The Spaces page should be Environments, showing each machine's
spaces and its usage.

## Round 17
The pages are Home, Environments and Kanban. Environments shows each
machine with whether it's online, the usage of each account on it (this
session and this week), and its spaces. Spaces have a new look, shown two
ways: a list with a colour edge and a row of status dots under each name,
or tiles two to a row. There are no big page titles, corners are tighter
throughout, and the background and the dark band at the top stay still
while the pages slide.

Said: the mocks make things up. "Same account as on MacBook" isn't how the
system works (round 17 hid the bars behind that line and invented account
names), tab names like "phone" and "android" have no real data behind them
(real tabs are numbered), and the kanban page is atrocious. Mocks must stay
grounded. What the real data has is now in [real-data.md](real-data.md).

Then: creating and removing spaces is planned, so New space is fine. The
problem is the made-up level between a space and its agents; there is
none.

## Round 18
The same structure, with only real data: the six agents on the MacBook
with their titles and status lines, the real spaces on both machines,
usage from the Usage screen, and the real Mission Control and Vega Omega
boards. Agents sit straight under their space. One phone shows right now;
the other shows example states, labelled as examples. The + sheet matches
the app's New agent and New card fields, with New space marked planned.
Kanban shows Board, and a new By agent view labelled as new.

Said: agents inside a space need a clear divider. Too much empty space at
the top of each page. The orb card is too big by default. Home sections
should be separated and labelled so you know where you are while
scrolling. The kanban boards could be better, and every board listed at
the top makes it harder to find things: switch boards from a picker,
filtered by environment. The goal is working efficiently on the phone.

## Round 19
Round 18 refined: a divider between agents in a space, less space at the
top of every page, a smaller orb card, section headers on Home that stick
under the bar as you scroll, and kanban with the board name as a button
that opens a picker grouped and filtered by environment. Kanban servers
are per machine, so boards belong to an environment.

Said about round 19: a sticky header is the right idea, but everything
still blends together, and parts of it look like Twitter Bootstrap. The
grey header box with a coloured left border, on grey cards with 1px
borders, is the Bootstrap look.

## Round 20
Home only, four phones. A puts each section on its own surface tinted in
its status colour, with the name sticking at the top of it. B uses large
section names with no boxes, and the shrunk orb bar shows the current
section's name in its colour. C runs a line in the status colour down the
left of each section, with the name sticking at its top. D makes each
section one block under a solid band in its colour, and the band sticks.
Cards lose their 1px borders in all four.

Picked B, big names.

## Round 21
Round 20 B carried to every page. Each machine's name on Environments is
a big name above its card, with its details on the line under it, and the
top of the screen names the machine you're scrolled into. The board name
on Kanban is the big name and still opens the board picker.

Said about round 21: Home is better and Environments is pretty good. The
Kanban page doesn't fit: it's ugly, not creative, not sleek and not easy
to use.

## Round 22
Kanban only, four phones on the real Vega Omega board, all in the Home
style with big names and the bar naming the section. A shows the columns
as sections. B groups by what can move: ready to start, moving, waiting
(new view). C groups by agent. D puts first the cards others wait on,
with the cards each holds up (new view). The board name opens the picker,
with a progress line under it. Tapping a card opens a sheet with column,
priority, agent, waiting on, holds up, and the description and latest
note for VO-4, VO-12 and VO-15, the cards read in full. Built on the
server's real "waiting on" field.

Said about round 22: the header and where its caret sits, the colours
(not obvious), the progress line and the Done / In progress / To do split
are good. Ready to start and Moving aren't the board's columns, and long
sections mean scrolling past them where a sideways swipe would do. No
search. The board picker sheet is disliked. On Environments and Kanban,
the gradient and small label at the top are disliked, and on
Environments the label named the previous machine while the last one was
on screen. Starting to lose faith.

## Round 23
One design, no options. The real columns sit side by side: swipe sideways
between them, each scrolls on its own, and the next column peeks in from
the right. A colour bar and tabs show each column's share and count: To
do slate, In progress teal (the running colour, same meaning), Done white.
Each column's card has a top edge in its colour. Search filters every
column by title, card number or agent. The board button (card prefix, name
and caret) opens a small menu grouped by machine. The side pages lose the
gradient and the label; Environments gets a plain solid strip at the top
once scrolled. Home now names the last section when you're at the bottom.

Said about round 23: better. Search should be an icon that animates
open, slides over full screen, and then you type. On Environments, the
solid bar at the top when you scroll is unwanted in the app.

## Round 24
Search is an icon beside the board button. Tapping it grows a circle from
the icon into a full-screen search over the app with the field focused,
results grouped by column, and Cancel shrinking it back. Environments has
nothing over the top while scrolling.

Said about round 24: getting there. Usage on Environments should start
collapsed, as a Usage section you can open. The orbs in the bar at the
top of Home aren't evenly spaced.

## Round 25
Each machine's usage is one Usage row, closed at first, with the lowest
limit on the line under it ("Codex Team has 8% left this session"). Tap
to open the meters. A machine whose usage wasn't read has no row. The
orbs were spaced by centre, which left half-size gaps at the ends; they
now have equal gaps at the ends and between them, in the card and the
small bar.

Said about round 25: Spaces should have the same kind of header row as
Usage, kept clean. Callouts have no design yet, and they're a new feature
to support.

## Round 26
Built on the 15 real callouts from the kanban server
(`GET /callouts` on 127.0.0.1:4317). t9k stopped with open decision #14,
so it is under Needs you, as the callouts plan says. The decision card
follows card D: space band, agent, a "Decision" label, the title, the
body's first line, the options, a Send button, then machine and time.
Options are the bold words that start each bullet, which is my
suggestion; the contract's answer is free text. The unread note #15 is
under To read, and opening it marks it read. On Environments, each
machine card has three rows: Usage (closed), Spaces (open) and Callouts
(closed), each with a title and a line under it. Callouts lists every
callout on the machine, pending first. A callout opens in a sheet with
the Markdown body, answer or reply, close without answering, and open
the chat. t9j's terminal is gone, so its callout says replies are off.
An agent counts once under You however many decisions it has, as t96
read David's "okay?" on #5.

Not shown yet: five open decisions from one agent, a blocking question
and decisions on one agent, the machine offline with queued replies, and
a callout as a block in the chat.

Answers by callout: #18 keep the Kanban columns swiping sideways. #16
leans toward decisions having clear options of their own, since
free-form bodies could get messy; the contract change is in #19.

#19 answered yes: decisions carry their own options. The contract
(features/kanban/notes/contract.md) and the callouts plan and TODO are
changed; the callouts session builds it.

## Round 27
Round 26 with options read from the callout's `options` field. #14 has an
example pair, labelled, since no real callout has options until the
server is rebuilt. A decision without options shows an Answer button.

## Round 28
Options went live on both machines (t96, commits up to 30d3936), and the
limit is going to 160 characters per option (edd0796, not live until the
servers restart). Built on the 24 live callouts with no example data:
t96's open #24 with three options is under Needs you. Answering matches
the desktop Inbox as t96 built it: options as a full-width list, then
Other answer and Close; picking one turns those into Send and Cancel, and
nothing is sent until Send; Other answer opens the text field. A closed
decision shows its options with the chosen one marked.

Said about round 28: remove the three-part bar in the Kanban header to
free space. Spacing and cohesion on Environments (agents under spaces)
and on Kanban: while scrolling, it's hard to see where one item stops and
the next starts.

## Round 29
Kanban loses the share bar; the tabs keep the counts. Every Kanban card
and search result is its own card with an 8px gap, with a dot in the
column's colour before the card number. On Environments an open space
gets a faint background, and its agents are separate tiles indented under
the space name; callouts under a machine are tiles too.

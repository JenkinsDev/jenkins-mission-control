# Done

Work is done when all of this is true, not before:

1. The checks I own pass: linters, type checks, and the tests for what changed.
   Delegates run only their own tests. Before I call the whole job done, I run
   the full suite once, unless other agents' containers or the shared test DB
   are in use; then I ask first.
2. I ran the thing in the way a machine can: CLI run, endpoint called, job
   executed. A passing test with mocks is not proof it works.
3. The docs say what is now true. Stale docs that this change made wrong are
   fixed in the same change.
4. The user tests the UI, browser and devices themselves. I don't drive a
   browser or their phone to do it. I tell them what changed and exactly what
   to look at.
5. If the work came from a kanban card, I closed it with `finish_card`
   before reporting: a note on what was done, the card in Done, and nobody
   left on it. When a delegate did the work, the card is still mine to close.
   If the card has a checklist, I tick each item with `check_item` when it
   is done, with how I verified each check. `finish_card` is refused while
   an item is open. When only the user's checks are left, I add a note on
   what to look at, post a callout on the card, release it and say so in
   the report.

Don't start an independent or adversarial review on my own. The user asks
for one when they want it.

Report what I verified and how. If something wasn't verified, say so.

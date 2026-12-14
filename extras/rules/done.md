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
4. David tests the UI, browser and device himself. I don't drive a browser or
   his phone to do it. I tell him what changed and exactly what to look at.

Don't start an independent or adversarial review on my own. David asks for
one when he wants it.

Report what I verified and how. If something wasn't verified, say so.

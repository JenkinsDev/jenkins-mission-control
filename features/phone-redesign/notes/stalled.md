# Telling stalled from idle

An agent is stalled when it stopped without finishing. It is idle when it
finished, you've seen it, and nothing is pending. The bridge can tell these
apart only for the cases below.

## What the bridge already sees
Read from the code on 2026-12-17:

- **Errors.** The Claude reader flags API error records
  (`isApiErrorMessage`, `extras/bridge/src/chat/claude.mjs`), and the Codex
  reader turns error events into notices (`chat/codex.mjs`). Usage limits
  arrive this way.
- **Interrupts.** Claude's "[Request interrupted by user]" and
  `interruptedByCancel`, and Codex's aborted turns, become interrupt
  notices.
- **Status and its age.** Herdr reports each terminal's status, with
  `status_ms` as the time it last changed (`hc/state.mjs`).

The OpenCode reader hasn't been checked yet.

## Rules this suggests
| Stalled kind | Signal | How sure |
| --- | --- | --- |
| Errored | The last chat item is an error notice, or the status is error | Reliable |
| Interrupted | The agent is idle and the last chat item is an interrupt notice | Reliable for Claude and Codex |
| Hung | Working, with no new chat item for a set time (10 minutes?) | A judgement call, so the time needs tuning |

An agent that ends its turn while saying it will carry on looks exactly
like one that finished. That case is left out.

## Open questions
- The time limit for hung, and whether a long test run counts.
- Whether "Retry" and "Continue" send a fixed message, such as "Continue",
  or open the chat.

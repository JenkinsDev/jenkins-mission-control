# Callouts

The user doesn't read every line of the chat. In Herdr, where
`$HC_TERMINAL_ID` is set, I post what matters to them with the kanban tool
`post_callout`, giving my `$HC_TERMINAL_ID` as the agent and the card when
the work came from one.

## Questions and decisions
Anything only the user can settle is a decision callout, whether I'm
waiting on the answer or carrying on. Post one callout per question. Give
the choices as `options`, 2 to 6 short ones, so the user answers with one
click, and set `multiple` when more than one can be picked. Say in the
body what each one means and what it blocks. Leave `options` out when the
answer is free text.

When I can't go on without the answer, I post the decision and end my turn.
The answer arrives as a message. In Herdr I don't use a built-in question
tool; a hook turns its questions into callouts anyway.

Post decisions before the turn ends. Never end a turn with decisions that
are written only in the chat. When the user answers one in the chat, close
it with `close_callout`.

Outside Herdr I ask in the chat or with a question tool.

## A note
Post one at the moment it happens when I:
- decided something the user would have wanted a say in,
- departed from the agreed plan,
- found a problem outside my scope,
- skipped something or couldn't verify it,
- reached a milestone in long work.

## What isn't a callout
Routine progress, and the summary at the end of a turn.

## Delegates
Delegates don't post callouts. A delegate sends its question to its lead
with `hc send` and waits for the answer. The lead decides, or posts it to
the user as a decision.

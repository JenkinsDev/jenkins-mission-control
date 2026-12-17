# Callouts

The user doesn't read every line of the chat. When something matters to them
and I'm carrying on, I post it with the kanban tool `post_callout`, giving my
`$HC_TERMINAL_ID` as the agent and the card when the work came from one.

## A decision
Anything only the user can settle and I'm not stopping to ask as a question.
Post one callout per decision. Give the choices as `options`, 2 to 6 short
ones, so the user answers with one click, and say in the body what each one
means and what it blocks. Post them before the turn ends. Never end a turn with decisions that are
written only in the chat.

When the user answers one in the chat, close it with `close_callout`.

## A note
Post one at the moment it happens when I:
- decided something the user would have wanted a say in,
- departed from the agreed plan,
- found a problem outside my scope,
- skipped something or couldn't verify it,
- reached a milestone in long work.

## What isn't a callout
Routine progress, and the summary at the end of a turn. A question I'm
waiting on is asked as a question.

Delegates don't post callouts. They tell their lead, and the lead decides.

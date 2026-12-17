# Kanban for agents

## Goal
Agents keep forgetting to update the kanban cards they work from. Cards stay
in In progress, stay claimed after the work is done, and carry no finish note.
The steps are written in only two places: the MCP server's instructions and
the first message of "Start agent". Both are easy to lose in a long session,
and agents started any other way never see the steps at all. A clean run also
takes about seven tool calls.

The MCP replies are also larger than they need to be. `get_board` on the MC
board was 6,574 characters of JSON, most of it finished cards and fields an
agent never uses, and every reply was sent twice (as text and as
`structuredContent`).

## Approach
- Two tools that do the whole start and the whole finish in one call each:
  `start_card` and `finish_card`.
- `done.md` says a card the work came from is finished before the work is
  reported done. The delegating skill says the lead agent owns the card.
- The "Start agent" brief on desktop and phone points at the two new tools.
- MCP replies become short markdown text. Reads show what an agent needs;
  writes answer with one line.
- `get_board` leaves out the cards in done columns unless asked for.
- `get_card` takes a list of cards, and `create_cards` creates several cards
  with their `needs` links in one call.

The REST API that Herdr and the phone use doesn't change.

## Decisions
- **Markdown text only, no `structuredContent`.** We don't know which copy a
  client shows the model, so sending both risks paying for the JSON anyway.
  The tools declare no `outputSchema`, so MCP doesn't require it. The only
  consumers are agents. Rejected: keeping both.
- **No `block_card` tool.** It would only add a note, which `add_note` does.
- **`start_card` moves to a column named "In progress" by default**, or to
  the `column` given, and leaves the card where it is when the project has
  no such column. Guessing "the next column" goes wrong on boards with a
  Backlog column.
- **`start_card` refuses a card claimed by someone else.** `claim_card` can
  still take it over on purpose.
- **The bundled tools check everything first, then make the changes.** The
  store has no way to run several mutations in one transaction, and adding
  one isn't worth it here. After the checks, the remaining steps can't fail
  on input.
- **`create_cards` checks all inputs before creating anything.** A link that
  turns out to loop is the only failure left after that. Its error names the
  cards already created, so the agent doesn't create them twice.
- **No Stop hook for now.** It would only cover Claude Code. We'll revisit
  it if the rule and the bundled tools don't fix the habit.

## Scope
In: the MCP tools and their replies, the contract, the Start agent brief on
desktop and phone, `done.md`, the delegating skill, docs.

Out: REST, the Herdr and phone views, hooks.

Desktop and phone: the only user-facing part is the Start agent brief, and
it changes the same way on both. Everything else is between agents and the
server.

## Docs
- `docs/setup/kanban.md` (MCP section)
- `features/kanban/notes/contract.md` (MCP section)

## Status
IN PROGRESS

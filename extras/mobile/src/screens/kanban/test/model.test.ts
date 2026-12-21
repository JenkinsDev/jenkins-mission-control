import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cardBrief,
} from '../brief.ts';
import {
  LINK_KINDS,
  afterLabel,
  linkChoices,
  needsTag,
  linkTargets,
  priorityLabel,
  priorityValue,
  prioritySections,
  isFirstWork,
  findCardTitle,
  cardDeleteNote,
  projectDeleteNote,
  waitingText,
  cardsByPriority,
  cardMatches,
  waitingOn,
  holdsUp,
} from '../model.ts';
import { cardModel } from '../model.ts';
import type { Board, Card, CardSummary, Priority } from '../types.ts';

function summary(
  id: string,
  column_id: number,
  position: number,
  priority: Priority | null = null,
  title = `Title ${id}`,
): CardSummary {
  return {
    id,
    column_id,
    position,
    title,
    agent: null,
    rev: 1,
    archived: false,
    updated_at: 0,
    priority,
    has_description: true,
  };
}

function boardFixture(): Board {
  const columns = [
    { id: 1, name: 'To do', position: 0, done: false, cards: [summary('A', 1, 0, 'urgent'), summary('B', 1, 1, 'high'), summary('C', 1, 2, null)] },
    { id: 2, name: 'Doing', position: 1, done: false, cards: [summary('D', 2, 0, 'high'), summary('E', 2, 1, 'normal')] },
    { id: 3, name: 'Done', position: 2, done: true, cards: [summary('Z', 3, 0, 'urgent')] },
  ];
  return {
    project: { id: 'P', name: 'Project', folder: '/p', archived: false, created_at: 0, updated_at: 0 },
    columns,
    links: [
      { id: 1, kind: 'needs', from: 'D', to: 'A' },
      { id: 2, kind: 'needs', from: 'E', to: 'B' },
      { id: 3, kind: 'with', from: 'A', to: 'C' },
    ],
    rev: 5,
  };
}

test('priority groups come from graph order and leave empty groups out', () => {
  const model = cardModel(boardFixture());
  const sections = prioritySections(model);
  assert.deepEqual(sections.map((section) => section.label), ['Urgent', 'High', 'Normal', 'No priority']);
  assert.deepEqual(sections[0].cards.map((card) => card.id), ['A']);
  assert.deepEqual(sections[1].cards.map((card) => card.id), ['B', 'D']);
  assert.deepEqual(sections[2].cards.map((card) => card.id), ['E']);
  assert.deepEqual(sections[3].cards.map((card) => card.id), ['C']);
  assert.equal(priorityLabel(null), 'No priority');
  assert.equal(priorityLabel('high'), 'High');
  assert.equal(priorityValue(0), 'urgent');
  assert.equal(priorityValue(4), null);
});

test('waiting labels and subtitles match the desktop words', () => {
  const model = cardModel(boardFixture());
  assert.equal(afterLabel(model, 'D'), 'After A');
  assert.equal(waitingText(['A', 'B']), 'After A and B');
  assert.equal(waitingText(['A', 'B', 'C']), 'After 3 cards');
  assert.equal(waitingText([]), null);
});

test('dependency groups show first work on top, singles after', () => {
  const model = cardModel(boardFixture());
  assert.equal(isFirstWork(model, 'A'), true);
  assert.equal(isFirstWork(model, 'D'), false);
});

test('cards sort by priority with no-priority last and board order kept in a tie', () => {
  const cards = [
    { ...summary('N1', 1, 0), priority: null },
    summary('L1', 1, 1, 'low'),
    summary('U1', 1, 2, 'urgent'),
    summary('H1', 1, 3, 'high'),
    summary('H2', 1, 4, 'high'),
  ];
  assert.deepEqual(cardsByPriority(cards).map((card) => card.id), ['U1', 'H1', 'H2', 'L1', 'N1']);
});

test('card search matches title, card number and agent title, ignoring case', () => {
  const card = { id: 'VO-17', title: 'Compare portfolio construction' };
  assert.equal(cardMatches(card, '', null), true);
  assert.equal(cardMatches(card, 'PORTFOLIO', null), true);
  assert.equal(cardMatches(card, 'vo-17', null), true);
  assert.equal(cardMatches(card, 'research lead', 'Research lead'), true);
  assert.equal(cardMatches(card, 'research lead', 'Other agent'), false);
});

test('waiting on and holds up are the unfinished needs links', () => {
  const model = cardModel(boardFixture());
  assert.deepEqual(waitingOn(model, 'D'), ['A']);
  assert.deepEqual(waitingOn(model, 'A'), []);
  assert.deepEqual(holdsUp(model, 'A'), ['D']);
  assert.deepEqual(holdsUp(model, 'B'), ['E']);
});

test('links split by kind and the search skips taken and done cards', () => {
  const board = boardFixture();
  const card: Pick<Card, 'id' | 'links'> = {
    id: 'A',
    links: [{ id: 3, kind: 'with', from: 'A', to: 'C' }],
  };
  assert.deepEqual(linkTargets(card, LINK_KINDS[2]), ['C']);
  assert.equal(needsTag({ id: 'A', links: [{ id: 1, kind: 'needs', from: 'A', to: 'D' }] }), 'After D');
  assert.deepEqual(linkChoices(board, card, '').map((item) => item.id), ['B', 'D', 'E']);
  assert.deepEqual(linkChoices(board, card, 'title d').map((item) => item.id), ['D']);
  assert.deepEqual(linkChoices(board, card, 'title e').map((item) => item.id), ['E']);
  assert.equal(findCardTitle(board, 'E'), 'Title E');
  assert.equal(findCardTitle(board, 'missing'), '');
  assert.equal(projectDeleteNote(1), "Its 1 card and its notes are deleted too. This can't be undone.");
  assert.equal(projectDeleteNote(3), "Its 3 cards and their notes are deleted too. This can't be undone.");
  assert.equal(cardDeleteNote(), "Its notes are deleted too. This can't be undone.");
});

test('the brief follows the desktop message exactly', () => {
  const card = {
    id: 'VO-35',
    title: 'Replay last month',
    description: 'Run the replay for November.',
  };
  const expected = [
    'Work on kanban card VO-35: Replay last month',
    'Run the replay for November.',
    'The card is on the mc-kanban MCP server. Begin with start_card, giving your $HC_TERMINAL_ID as the agent and a note on what you will do. It claims the card, moves it to In progress and shows it to you. If you get blocked, say why with add_note. When the work is done, call finish_card with a note on what you did. It moves the card to Done and releases it.',
  ].join('\n\n');
  assert.equal(cardBrief(card), expected);
  const without = cardBrief({ ...card, description: '' });
  assert.equal(without, [
    'Work on kanban card VO-35: Replay last month',
    'The card is on the mc-kanban MCP server. Begin with start_card, giving your $HC_TERMINAL_ID as the agent and a note on what you will do. It claims the card, moves it to In progress and shows it to you. If you get blocked, say why with add_note. When the work is done, call finish_card with a note on what you did. It moves the card to Done and releases it.',
  ].join('\n\n'));
});

test('search also matches a card by its tag labels', () => {
  const card = { title: 'Desktop card', id: 'MC-67', tags: ['needs_verification' as const] };
  assert.equal(cardMatches(card, 'needs verif', null), true);
  assert.equal(cardMatches(card, 'decision', null), false);
  assert.equal(cardMatches({ title: 'Desktop card', id: 'MC-67' }, 'needs verif', null), false);
});

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CHECKLIST_TITLE,
  HISTORY_TITLE,
  ITEM_KIND_CHOICES,
  cardEvents,
  cardItems,
  cardTags,
  checklistCount,
  eventCountText,
  eventWhat,
  hasHistory,
  historyByline,
  historyRow,
  itemCount,
  itemKindLabel,
  itemStatusText,
  tagLabel,
  tagLabels,
  whoText,
} from '../items.ts';
import type { Card, Event, Item } from '../types.ts';

function item(overrides: Partial<Item> = {}): Item {
  return {
    id: 41,
    position: 0,
    kind: 'todo',
    text: 'Add the item routes',
    state: 'open',
    note: null,
    done_by: null,
    done_at: null,
    ...overrides,
  };
}

function event(overrides: Partial<Event> = {}): Event {
  return {
    id: 1,
    kind: 'created',
    actor: 'user',
    detail: null,
    created_at: 0,
    ...overrides,
  };
}

test('section titles and item kind labels match the shared wording', () => {
  assert.equal(CHECKLIST_TITLE, 'Checklist');
  assert.equal(HISTORY_TITLE, 'History');
  assert.equal(itemKindLabel('todo'), '');
  assert.equal(itemKindLabel('check'), 'Check');
  assert.equal(itemKindLabel('human_check'), 'Your check');
});

test('add row kind choices name the three kinds in order', () => {
  assert.deepEqual(
    ITEM_KIND_CHOICES.map((choice) => [choice.value, choice.label]),
    [
      ['todo', 'To-do'],
      ['check', 'Check'],
      ['human_check', 'Your check'],
    ],
  );
});

test('tags use the shared labels and keep unknown tag text', () => {
  assert.equal(tagLabel('needs_verification'), 'Needs verification');
  assert.equal(tagLabel('decision'), 'Decision');
  assert.equal(tagLabel('other'), 'other');
  assert.deepEqual(tagLabels(['needs_verification', 'decision']), ['Needs verification', 'Decision']);
  assert.deepEqual(tagLabels(undefined), []);
});

test('the checklist count is done or skipped over total, and absent without items', () => {
  assert.equal(checklistCount({ done: 2, total: 5 }), '2/5');
  assert.equal(checklistCount({ done: 0, total: 3 }), '0/3');
  assert.equal(checklistCount({ done: 0, total: 0 }), null);
  assert.equal(checklistCount(undefined), null);
  assert.equal(checklistCount(null), null);
});

test('item count counts done and skipped items over the whole list', () => {
  const items = [
    item({ id: 1, state: 'done' }),
    item({ id: 2, state: 'skipped' }),
    item({ id: 3, state: 'open' }),
  ];
  assert.deepEqual(itemCount(items), { done: 2, total: 3 });
  assert.equal(checklistCount(itemCount(items)), '2/3');
  assert.deepEqual(itemCount([]), { done: 0, total: 0 });
  assert.equal(checklistCount(itemCount([])), null);
});

test('event count text is singular for one event and plural otherwise', () => {
  assert.equal(eventCountText(0), '0 events');
  assert.equal(eventCountText(1), '1 event');
  assert.equal(eventCountText(6), '6 events');
});

test('history byline stays empty when the action already names the actor', () => {
  assert.equal(historyByline(event({ kind: 'created', actor: 'user' }), { who: 'You' }), 'You');
  assert.equal(
    historyByline(event({ kind: 'claimed', actor: 't9' }), { who: 't9' }),
    '',
  );
  assert.equal(
    historyByline(event({ kind: 'released', actor: 't9' }), { who: 't9' }),
    '',
  );
});

test('missing items, events and tags from an older server read as empty', () => {
  const oldCard = { id: 'MC-69' } as Card;
  assert.deepEqual(cardItems(oldCard), []);
  assert.deepEqual(cardEvents(oldCard), []);
  assert.deepEqual(cardTags(oldCard), []);
  assert.equal(hasHistory(oldCard), false);
  assert.deepEqual(cardItems(null), []);
  assert.deepEqual(cardEvents(null), []);
  assert.deepEqual(cardTags(null), []);

  const items = [item()];
  const events = [event()];
  assert.deepEqual(cardItems({ items } as Card), items);
  assert.deepEqual(cardEvents({ events } as Card), events);
  assert.deepEqual(cardTags({ tags: ['decision'] } as Card), ['decision']);
  assert.equal(hasHistory({ events } as Card), true);
});

test('who text is You for the user, the agent text for an agent and empty for null', () => {
  assert.equal(whoText('user'), 'You');
  assert.equal(whoText('t9'), 't9');
  assert.equal(whoText(null), '');
  assert.equal(whoText(undefined), '');
});

test('closed items show who closed them and the note, and skipped items show Skipped', () => {
  assert.equal(itemStatusText(item()), '');
  assert.equal(itemStatusText(item({ state: 'done', done_by: 'user' })), 'You');
  assert.equal(
    itemStatusText(item({ state: 'done', done_by: 'user', note: 'Checked on the phone' })),
    'You: Checked on the phone',
  );
  assert.equal(
    itemStatusText(item({ state: 'done', done_by: 't9', note: 'node --test, 12 pass' })),
    't9: node --test, 12 pass',
  );
  assert.equal(
    itemStatusText(item({ state: 'skipped', done_by: 't9', note: 'No changelog' })),
    'Skipped: No changelog',
  );
  assert.equal(itemStatusText(item({ state: 'skipped', done_by: 't9', note: null })), 'Skipped');
});

test('history rows pair who with what for every event kind', () => {
  assert.deepEqual(historyRow(event({ kind: 'created' })), { who: 'You', what: 'Created' });
  assert.deepEqual(
    historyRow(event({ kind: 'moved', detail: { from: 'To do', to: 'In progress' } })),
    { who: 'You', what: 'Moved from To do to In progress' },
  );
  assert.deepEqual(
    historyRow(event({ kind: 'claimed', actor: 't9', detail: { agent: 't9' } })),
    { who: 't9', what: 'Claimed by t9' },
  );
  assert.deepEqual(
    historyRow(event({ kind: 'released', actor: 't9', detail: { agent: 't9' } })),
    { who: 't9', what: 'Released by t9' },
  );
  assert.deepEqual(historyRow(event({ kind: 'archived' })), { who: 'You', what: 'Archived' });
  assert.deepEqual(historyRow(event({ kind: 'restored' })), { who: 'You', what: 'Restored' });
  assert.deepEqual(
    historyRow(event({ kind: 'item_done', detail: { item: 41, text: 'Add the routes' } })),
    { who: 'You', what: 'Ticked Add the routes' },
  );
  assert.deepEqual(
    historyRow(event({ kind: 'item_skipped', detail: { item: 41, text: 'Update the changelog' } })),
    { who: 'You', what: 'Skipped Update the changelog' },
  );
  assert.deepEqual(
    historyRow(event({ kind: 'item_reopened', detail: { item: 41, text: 'Add the routes' } })),
    { who: 'You', what: 'Reopened Add the routes' },
  );
  assert.deepEqual(historyRow(event({ kind: 'something_new', actor: null })), {
    who: '',
    what: 'something_new',
  });
});

test('history rows stay readable with missing details', () => {
  assert.equal(eventWhat({ kind: 'moved', detail: null }), 'Moved');
  assert.equal(eventWhat({ kind: 'moved', detail: { from: 'To do' } }), 'Moved from To do');
  assert.equal(eventWhat({ kind: 'claimed', detail: null }), 'Claimed');
  assert.equal(eventWhat({ kind: 'released', detail: null }), 'Released');
  assert.equal(eventWhat({ kind: 'item_done', detail: null }), 'Ticked');
  assert.equal(eventWhat({ kind: 'item_skipped', detail: null }), 'Skipped');
  assert.equal(eventWhat({ kind: 'item_reopened', detail: null }), 'Reopened');
});

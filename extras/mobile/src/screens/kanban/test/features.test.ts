import test from 'node:test';
import assert from 'node:assert/strict';

import {
  archivedText,
  boardFeatures,
  columnCounts,
  featureSections,
  featuresOfCard,
  filterColumns,
  hasFeatures,
  lastActivityText,
  needsLookCount,
  orderedFeatures,
  stateText,
  timeAgo,
  toggleFeature,
} from '../features.ts';
import type { Board, CardSummary, Feature, FeatureState } from '../types.ts';

const HOUR = 3600000;
const DAY = 24 * HOUR;
const NOW = new Date(2026, 11, 18, 12, 0).getTime();

function feature(slug: string, state: FeatureState, extra: Partial<Feature> = {}): Feature {
  return {
    id: slug.length,
    slug,
    title: slug,
    archived: false,
    state,
    cards: [],
    open: 0,
    last_activity: null,
    created_at: NOW - 30 * DAY,
    updated_at: NOW - 30 * DAY,
    ...extra,
  };
}

function card(id: string, features?: string[]): CardSummary {
  return {
    id,
    column_id: 1,
    position: 0,
    title: id,
    agent: null,
    rev: 1,
    archived: false,
    updated_at: NOW,
    priority: null,
    has_description: false,
    features,
  };
}

const LIST = [
  feature('kanban', 'no_cards'),
  feature('phone-redesign', 'stale', { cards: ['MC-30'], open: 1, last_activity: NOW - 9 * DAY }),
  feature('mobile', 'active', { cards: ['MC-44'], open: 2, last_activity: NOW - 19 * HOUR }),
  feature('ask-via-callouts', 'nothing_left', { cards: ['MC-48'], last_activity: NOW - 13 * 60000 }),
  feature('callouts', 'active', { open: 1, last_activity: NOW - 2 * HOUR }),
];

test('features are ordered nothing left, stale, active, no cards, keeping server order inside', () => {
  assert.deepEqual(orderedFeatures(LIST).map((f) => f.slug), [
    'ask-via-callouts',
    'phone-redesign',
    'mobile',
    'callouts',
    'kanban',
  ]);
});

test('sections follow the mock and leave out empty groups', () => {
  assert.deepEqual(
    featureSections(LIST).map((s) => [s.title, s.features.map((f) => f.slug)]),
    [
      ['Needs a look', ['ask-via-callouts', 'phone-redesign']],
      ['Active', ['mobile', 'callouts']],
      ['No cards yet', ['kanban']],
    ],
  );
  assert.deepEqual(featureSections([LIST[0]]).map((s) => s.title), ['No cards yet']);
  assert.equal(needsLookCount(LIST), 2);
});

test('state wording is the same on both screens', () => {
  assert.equal(stateText(LIST[0], NOW), 'No cards yet');
  assert.equal(stateText(LIST[1], NOW), 'No activity for 9 days');
  assert.equal(stateText(LIST[2], NOW), '2 open');
  assert.equal(stateText(LIST[3], NOW), 'Nothing left');
});

test('last activity is written out and left off when stale or without cards', () => {
  assert.equal(lastActivityText(LIST[2], NOW), 'Last activity 19 hours ago');
  assert.equal(lastActivityText(LIST[3], NOW), 'Last activity 13 minutes ago');
  assert.equal(lastActivityText(LIST[1], NOW), '');
  assert.equal(lastActivityText(LIST[0], NOW), '');
  assert.equal(timeAgo(NOW - 1000, NOW), 'just now');
  assert.equal(timeAgo(NOW - 60000, NOW), '1 minute ago');
  assert.equal(timeAgo(NOW - HOUR, NOW), '1 hour ago');
  assert.equal(timeAgo(NOW - 30 * HOUR, NOW), 'yesterday');
  assert.equal(timeAgo(NOW - 3 * DAY, NOW), '3 days ago');
});

test('archived text names the day and the cards', () => {
  assert.equal(archivedText(feature('a', 'no_cards', { updated_at: NOW - HOUR }), NOW), 'Archived today');
  assert.equal(
    archivedText(feature('a', 'active', { updated_at: new Date(2026, 11, 3).getTime(), cards: ['MC-1'] }), NOW),
    'Archived on 3 December, 1 card',
  );
});

test('a card lists its known features in list order', () => {
  assert.deepEqual(
    featuresOfCard(card('MC-44', ['mobile', 'phone-redesign', 'gone']), LIST).map((f) => f.slug),
    ['phone-redesign', 'mobile'],
  );
  assert.deepEqual(featuresOfCard(card('MC-1'), LIST), []);
  assert.deepEqual(toggleFeature(['a', 'b'], 'a'), ['b']);
  assert.deepEqual(toggleFeature(['b'], 'a'), ['b', 'a']);
});

test('the filter keeps only the feature cards in every column', () => {
  const columns = [
    { id: 1, name: 'To do', cards: [card('MC-1'), card('MC-30')] },
    { id: 2, name: 'Done', cards: [card('MC-2')] },
  ];
  const picked = feature('x', 'active', { cards: ['MC-30', 'MC-2'] });
  assert.deepEqual(filterColumns(columns, picked).map((c) => c.cards.map((k) => k.id)), [['MC-30'], ['MC-2']]);
  assert.deepEqual(filterColumns(columns, null).map((c) => c.cards.length), [2, 1]);

  const board = {
    columns: columns.map((c, position) => ({ ...c, position, done: position === 1 })),
  } as unknown as Board;
  assert.deepEqual(columnCounts(board, picked), [
    { id: 1, name: 'To do', count: 1 },
    { id: 2, name: 'Done', count: 1 },
  ]);
});

test('a server without features gives an empty list and says so', () => {
  const old = { columns: [] } as unknown as Board;
  assert.equal(hasFeatures(old), false);
  assert.deepEqual(boardFeatures(old), []);
  assert.equal(hasFeatures({ columns: [], features: [] } as unknown as Board), true);
  assert.deepEqual(boardFeatures(null), []);
});

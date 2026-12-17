import test from 'node:test';
import assert from 'node:assert/strict';
import { pageForTab, tabForPage } from '../tabs-store.ts';

test('pages are Agents, Callouts, Environments and Kanban, in that order', () => {
  assert.equal(tabForPage(0), 'inbox');
  assert.equal(tabForPage(1), 'callouts');
  assert.equal(tabForPage(2), 'spaces');
  assert.equal(tabForPage(3), 'kanban');
});

test('every page maps back to itself', () => {
  for (const page of [0, 1, 2, 3] as const) {
    assert.equal(pageForTab(tabForPage(page)), page);
  }
});

test('older tab names still open their pages', () => {
  assert.equal(pageForTab('inbox'), 0);
  assert.equal(pageForTab('callouts'), 1);
  assert.equal(pageForTab('spaces'), 2);
  assert.equal(pageForTab('usage'), 2);
  assert.equal(pageForTab('kanban'), 3);
  assert.equal(pageForTab('new'), null);
});

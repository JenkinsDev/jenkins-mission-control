import test from 'node:test';
import assert from 'node:assert/strict';

import { rd } from '../../../ui/tokens.ts';
import { cardCountText, columnColor, machineKind } from '../board.ts';

test('column colours follow the mock: Done white, first column slate, rest teal', () => {
  assert.equal(columnColor({ done: true }, 0), rd.done);
  assert.equal(columnColor({ done: false }, 0), rd.todo);
  assert.equal(columnColor({ done: false }, 1), rd.inProgress);
  assert.equal(columnColor({ done: false }, 2), rd.inProgress);
});

test('card counts use singular and plural words', () => {
  assert.equal(cardCountText(0), '0 cards');
  assert.equal(cardCountText(1), '1 card');
  assert.equal(cardCountText(3), '3 cards');
});

test('darwin machines are laptops and the rest desks', () => {
  assert.equal(machineKind('darwin'), 'laptop');
  assert.equal(machineKind('linux'), 'desk');
  assert.equal(machineKind(null), 'desk');
});

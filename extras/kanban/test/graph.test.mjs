import test from 'node:test';
import assert from 'node:assert/strict';
import {
  readBoard, inPriority, groupsOf, mapOf, linkedTo,
} from '../../herdr-app/mods/hd-kanban/graph.js';

// cards: 'id' or 'id:priority'. links: 'b>a' (b needs a) or 'a=b' (together).
function board(columns, links = []) {
  return {
    columns: columns.map(({ name, done = false, cards }) => ({
      name,
      done,
      cards: cards.map((text, position) => {
        const [id, priority = null] = text.split(':');
        return { id, priority, position };
      }),
    })),
    links: links.map((text, id) => {
      const kind = text.includes('=') ? 'with' : 'needs';
      const [from, to] = text.split(/[>=]/);
      return { id, kind, from, to };
    }),
  };
}

const ids = (cards) => cards.map((card) => card.id);

function assertClean(model, cards) {
  const map = mapOf(model, cards);
  const boxes = [...map.boxes.values()];
  for (const [i, a] of boxes.entries()) {
    assert.ok(a.x >= 0 && a.y >= 0 && a.x + a.width <= map.width && a.y + a.height <= map.height);
    for (const b of boxes.slice(i + 1)) {
      assert.ok(
        a.x !== b.x || a.y + a.height <= b.y || b.y + b.height <= a.y,
        'cards should not overlap',
      );
    }
  }
  for (const { before, after, points } of map.lines) {
    assert.ok(map.boxes.get(before).x < map.boxes.get(after).x, 'work runs left to right');
    // Between gaps a line is level; it must miss every card in that column.
    for (let i = 1; i + 1 < points.length; i += 2) {
      const [x, y] = points[i];
      assert.equal(points[i + 1][1], y);
      assert.ok(!boxes.some((b) => b.x === x && y >= b.y && y <= b.y + b.height), 'a line misses cards');
    }
  }
  for (const join of map.joins) assert.ok(join.to > join.from);
  return map;
}

test('waiting, finished and missing cards', () => {
  const model = readBoard(board(
    [{ name: 'To do', cards: ['a', 'b', 'c'] }, { name: 'Shipped', done: true, cards: ['d'] }],
    ['b>a', 'c>d', 'c>gone'],
  ));
  assert.deepEqual(ids(model.cards), ['a', 'b', 'c']);
  assert.deepEqual(model.waiting.get('b'), ['a']);
  assert.deepEqual(model.waiting.get('c'), []);
  assert.deepEqual(ids(readBoard({ columns: board([{ name: 'x', cards: ['a'] }]).columns }).cards), ['a']);
});

test('priority order, and cards that hold up more important ones', () => {
  const model = readBoard(board(
    [{ name: 'To do', cards: ['a:urgent', 'b:low', 'c', 'e:urgent'] }, { name: 'Doing', cards: ['d:urgent'] }],
    ['a>b', 'b>c'],
  ));
  assert.deepEqual(ids(inPriority(model, 0)), ['d', 'e', 'a']);
  assert.deepEqual(ids(inPriority(model, 4)), ['c']);
  assert.deepEqual([...model.holdsUp], [['b', 0], ['c', 0]]);
  assert.deepEqual([...linkedTo(model, 'b')].sort(), ['a', 'b', 'c']);
});

test('groups put the most important first and leave single cards out', () => {
  const model = readBoard(board(
    [{ name: 'To do', cards: ['a:low', 'b', 'c:urgent', 'd', 'e', 'f:high'] }],
    ['b>a', 'c=d'],
  ));
  const groups = groupsOf(model);
  assert.deepEqual(groups.linked.map(ids), [['c', 'd'], ['a', 'b']]);
  assert.deepEqual(ids(groups.single), ['f', 'e']);
});

test('maps: long links get a free lane and joined cards stand together', () => {
  const links = ['e>b', 'g>c', 'g>d', 'g>e', 'h>a', 'h>f', 'h>g', 'i>h', 'i>a', 'a=b'];
  const model = readBoard(board([{ name: 'To do', cards: [...'abcdefghi'] }], links));
  const map = assertClean(model, model.cards);
  assert.equal(map.boxes.get('a').x, map.boxes.get('b').x);
  assert.equal(map.joins.length, 1);
  assert.equal(map.lines.length, 9);
});

test('maps stay clean on random boards', () => {
  let seed = 7;
  const random = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 65536) % n; };
  for (let round = 0; round < 200; round += 1) {
    const count = 2 + random(14);
    const names = Array.from({ length: count }, (_, i) => `c${i}`);
    const links = new Set();
    // Pairs that go together are neighbours here, and links skip past them, so no loops.
    const pair = (i) => Math.floor(i / 2);
    for (let i = 0; i < count; i += 1) {
      const a = random(count), b = random(count);
      if (pair(a) > pair(b)) links.add(`c${a}>c${b}`);
      if (i % 2 === 1 && random(3) === 0) links.add(`c${i - 1}=c${i}`);
    }
    const model = readBoard(board([{ name: 'To do', cards: names }], [...links]));
    for (const group of groupsOf(model).linked) assertClean(model, group);
  }
});

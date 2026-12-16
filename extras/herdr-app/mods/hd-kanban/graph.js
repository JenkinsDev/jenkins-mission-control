// What the links and priorities of a board mean: which cards wait, in what
// order the work can be done, and where each card sits on the dependency map.
// Nothing is drawn here. Tested by extras/kanban/test/graph.test.mjs.

export const PRIORITIES = ["urgent", "high", "normal", "low"];
// A priority's place, most important first. No priority comes last.
export const rankOf = (card) => {
  const at = PRIORITIES.indexOf(card.priority);
  return at < 0 ? PRIORITIES.length : at;
};

const CARD = { width: 264, height: 92 };
const GAP = { x: 64, y: 14 };
const LANE = 10; // the height kept free for a line that passes a column of cards

// Joins ids into groups. Returns a function that gives an id's group.
function joiner(pairs) {
  const parent = new Map();
  const find = (id) => {
    while (parent.has(id)) id = parent.get(id);
    return id;
  };
  for (const [a, b] of pairs) {
    const x = find(a), y = find(b);
    if (x !== y) parent.set(x, y);
  }
  return find;
}

// The unfinished cards of a board and how they depend on each other.
//   needs     [before, after] pairs: `before` has to be finished first
//   together  [a, b] pairs that are finished together
//   step      card id -> how many rounds of work come before it
//   waiting   card id -> the unfinished cards it needs
//   holdsUp   card id -> the rank of the most important card behind it, when
//             that is more important than the card itself
export function readBoard(board) {
  const cards = [];
  board.columns.forEach((column, at) => {
    if (column.done) return;
    for (const card of column.cards) cards.push({ ...card, column: column.name, columnAt: at });
  });
  const byId = new Map(cards.map((card) => [card.id, card]));
  const open = (board.links ?? []).filter((link) => byId.has(link.from) && byId.has(link.to));
  const needs = open.filter((link) => link.kind === "needs").map((link) => [link.to, link.from]);
  const together = open.filter((link) => link.kind === "with").map((link) => [link.from, link.to]);

  const step = new Map(cards.map((card) => [card.id, 0]));
  // The server refuses loops, so this settles within one pass per card.
  for (let pass = 0, moved = true; moved && pass <= cards.length * 2; pass++) {
    moved = false;
    const raise = (id, to) => { if (step.get(id) < to) { step.set(id, to); moved = true; } };
    for (const [before, after] of needs) raise(after, step.get(before) + 1);
    for (const [a, b] of together) { raise(a, step.get(b)); raise(b, step.get(a)); }
  }

  const waiting = new Map(cards.map((card) => [card.id, []]));
  for (const [before, after] of needs) waiting.get(after).push(before);

  const model = { cards, byId, needs, together, step, waiting, holdsUp: new Map() };
  for (const card of cards) {
    const behind = reach(model, card.id, 0).map((id) => rankOf(byId.get(id)));
    const top = Math.min(...behind, PRIORITIES.length);
    if (top < rankOf(card)) model.holdsUp.set(card.id, top);
  }
  return model;
}

// Every card after `id` (side 0) or before it (side 1), however far.
function reach(model, id, side) {
  const seen = new Set();
  const todo = [id];
  while (todo.length) {
    const at = todo.pop();
    for (const pair of model.needs) {
      const next = pair[1 - side];
      if (pair[side] !== at || seen.has(next)) continue;
      seen.add(next);
      todo.push(next);
    }
  }
  return [...seen];
}

// A card and every card it is linked to: before it, after it, and beside it.
export function linkedTo(model, id) {
  const all = new Set([id, ...reach(model, id, 0), ...reach(model, id, 1)]);
  for (const [a, b] of model.together) {
    if (a === id) all.add(b);
    if (b === id) all.add(a);
  }
  return all;
}

// The cards of one priority: what can be done first on top, and among those
// the ones furthest along the board.
export function inPriority(model, rank) {
  return model.cards.filter((card) => rankOf(card) === rank).sort((a, b) =>
    model.step.get(a.id) - model.step.get(b.id)
    || b.columnAt - a.columnAt
    || a.position - b.position);
}

// The groups of linked cards, the one with the most important card first, and
// the cards without links.
export function groupsOf(model) {
  const find = joiner([...model.needs, ...model.together]);
  const groups = new Map();
  for (const card of model.cards) {
    const key = find(card.id);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(card);
  }
  const best = (cards) => Math.min(...cards.map(rankOf));
  const all = [...groups.values()];
  return {
    linked: all.filter((cards) => cards.length > 1).sort((a, b) => best(a) - best(b)),
    single: all.filter((cards) => cards.length === 1).flat().sort((a, b) => rankOf(a) - rankOf(b)),
  };
}

// Places one group on a map. Cards stand in columns by the order of work, each
// as close to what needs it as it can be. A line that passes a column gets a
// free lane there, so it never runs behind a card.
//   boxes  card id -> { x, y, width, height }
//   lines  { before, after, points: [[x, y], ...] } from a right edge to a left edge,
//          two points for each gap between columns
//   joins  { a, b, x, from, to } between cards that go together
export function mapOf(model, cards) {
  const ids = new Set(cards.map((card) => card.id));
  const needs = model.needs.filter(([id]) => ids.has(id));
  const together = model.together.filter(([id]) => ids.has(id));
  const cluster = joiner(together);

  const at = new Map(cards.map((card) => [card.id, model.step.get(card.id)]));
  for (let pass = 0, moved = true; moved && pass <= cards.length * 2; pass++) {
    moved = false;
    for (const root of new Set(cards.map((card) => cluster(card.id)))) {
      const members = cards.filter((card) => cluster(card.id) === root).map((card) => card.id);
      const after = needs.filter(([id]) => members.includes(id)).map(([, id]) => at.get(id));
      if (!after.length) continue;
      const to = Math.min(...after) - 1;
      for (const id of members) if (at.get(id) !== to) { at.set(id, to); moved = true; }
    }
  }
  const first = Math.min(...at.values());

  const nodes = new Map();
  const add = (id, column, height) => nodes.set(id, { id, column: column - first, height, y: 0, pull: 0 });
  for (const card of cards) add(card.id, at.get(card.id), CARD.height);
  const ways = needs.map(([before, after]) => {
    const way = [before];
    for (let column = at.get(before) + 1; column < at.get(after); column++) {
      const id = `${before}>${after}@${column}`;
      add(id, column, LANE);
      way.push(id);
    }
    return { before, after, way: [...way, after] };
  });

  const columns = [];
  for (const node of nodes.values()) (columns[node.column] ??= []).push(node);
  const middle = (node) => node.y + node.height / 2;
  const mean = (list) => list.reduce((sum, n) => sum + n, 0) / list.length;
  const neighbours = [new Map(), new Map()];
  for (const { way } of ways) {
    for (let i = 1; i < way.length; i++) {
      for (const [side, id, other] of [[0, way[i], way[i - 1]], [1, way[i - 1], way[i]]]) {
        if (!neighbours[side].has(id)) neighbours[side].set(id, []);
        neighbours[side].get(id).push(nodes.get(other));
      }
    }
  }
  for (const column of columns) {
    let y = 0;
    for (const node of column) { node.y = y; y += node.height + GAP.y; }
  }

  // Pulls a column towards its neighbours on one side, then spreads it out.
  const settle = (column, side) => {
    for (const node of column) {
      const near = neighbours[side].get(node.id);
      node.pull = near ? mean(near.map(middle)) : middle(node);
    }
    const pulls = new Map();
    for (const node of column) {
      const key = cluster(node.id);
      if (!pulls.has(key)) pulls.set(key, []);
      pulls.get(key).push(node.pull);
    }
    const order = new Map([...pulls.keys()].map((key, i) => [key, i]));
    const key = (node) => cluster(node.id);
    column.sort((a, b) => mean(pulls.get(key(a))) - mean(pulls.get(key(b)))
      || order.get(key(a)) - order.get(key(b)) || a.pull - b.pull);
    let y = -Infinity;
    for (const node of column) {
      node.y = Math.max(y, node.pull - node.height / 2);
      y = node.y + node.height + GAP.y;
    }
    const drift = mean(column.map((node) => middle(node) - node.pull));
    for (const node of column) node.y -= drift;
  };
  for (let sweep = 0; sweep < 8; sweep++) {
    for (let i = 1; i < columns.length; i++) settle(columns[i], 0);
    for (let i = columns.length - 2; i >= 0; i--) settle(columns[i], 1);
  }

  const top = Math.min(...[...nodes.values()].map((node) => node.y));
  for (const node of nodes.values()) {
    node.y = Math.round(node.y - top);
    node.x = node.column * (CARD.width + GAP.x);
  }

  const joins = [];
  for (const column of columns) {
    column.forEach((node, i) => {
      const next = column[i + 1];
      if (!next || cluster(node.id) !== cluster(next.id)) return;
      joins.push({ a: node.id, b: next.id, x: node.x + 24, from: node.y + node.height, to: next.y });
    });
  }
  return {
    width: columns.length * (CARD.width + GAP.x) - GAP.x,
    height: Math.max(...[...nodes.values()].map((node) => node.y + node.height)),
    boxes: new Map(cards.map((card) => {
      const { x, y } = nodes.get(card.id);
      return [card.id, { x, y, ...CARD }];
    })),
    lines: ways.map(({ before, after, way }) => ({
      before, after,
      points: way.slice(1).flatMap((id, i) => {
        const a = nodes.get(way[i]), b = nodes.get(id);
        return [[a.x + CARD.width, middle(a)], [b.x, middle(b)]];
      }),
    })),
    joins,
  };
}

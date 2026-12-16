import test from 'node:test';
import assert from 'node:assert/strict';

import { readBoard } from '../graph.ts';
import { NODE, canvasOf } from '../tree.ts';
import type { Board, CardSummary } from '../types.ts';

function board(ids: string[], links: [string, string, 'needs' | 'with'][]): Board {
  const cards = ids.map((id, position) => ({
    id, column_id: 1, position, title: id, agent: null, rev: 1, archived: false,
    updated_at: 0, priority: null, has_description: false,
  })) as CardSummary[];
  return {
    project: { id: 'P', name: 'P', folder: '/p', archived: false, created_at: 0, updated_at: 0 },
    columns: [{ id: 1, name: 'To do', position: 0, done: false, cards }],
    links: links.map(([from, to, kind], id) => ({ id, from, to, kind })),
  } as Board;
}

function layout(ids: string[], links: [string, string, 'needs' | 'with'][]) {
  const canvas = canvasOf(readBoard(board(ids, links)));
  return { canvas, at: new Map(canvas.nodes.map((node) => [node.card.id, node])) };
}

// B, C and D need A; E needs all three; F needs E and also A, past two rows.
const WIDE: [string, string, 'needs' | 'with'][] = [
  ['B', 'A', 'needs'], ['C', 'A', 'needs'], ['D', 'A', 'needs'],
  ['E', 'B', 'needs'], ['E', 'C', 'needs'], ['E', 'D', 'needs'],
  ['F', 'E', 'needs'], ['F', 'A', 'needs'], ['C', 'D', 'with'],
  ['Y', 'X', 'needs'],
];
const IDS = ['A', 'B', 'C', 'D', 'E', 'F', 'X', 'Y', 'L1', 'L2', 'L3'];

test('work runs down: every card is below what it needs', () => {
  const { at } = layout(IDS, WIDE);
  for (const [after, before, kind] of WIDE) {
    if (kind === 'needs') assert.ok(at.get(after)!.y >= at.get(before)!.y + NODE.height, `${after} under ${before}`);
    else assert.equal(at.get(after)!.y, at.get(before)!.y);
  }
});

test('no two cards touch, and all of them are on the canvas', () => {
  const { canvas } = layout(IDS, WIDE);
  assert.equal(canvas.nodes.length, IDS.length);
  for (const a of canvas.nodes) {
    assert.ok(a.x >= 0 && a.y >= 0);
    assert.ok(a.x + NODE.width <= canvas.width && a.y + NODE.height <= canvas.height);
    for (const b of canvas.nodes) {
      if (a === b) continue;
      const clear = Math.abs(a.x - b.x) >= NODE.width || Math.abs(a.y - b.y) >= NODE.height;
      assert.ok(clear, `${a.card.id} and ${b.card.id} overlap`);
    }
  }
});

test('lines join the right cards and pass no card on the way', () => {
  const { canvas, at } = layout(IDS, WIDE);
  for (const { before, after, parts } of canvas.lines) {
    const from = at.get(before)!;
    const to = at.get(after)!;
    const start = parts[0];
    const end = parts[parts.length - 1];
    assert.ok(Math.abs(start.x1 - (from.x + NODE.width / 2)) < 0.01);
    assert.equal(start.y1, from.y + NODE.height);
    assert.ok(Math.abs(end.x2 - (to.x + NODE.width / 2)) < 0.01);
    assert.equal(end.y2, to.y);
    parts.forEach((part, i) => {
      assert.ok(part.y2 > part.y1);
      if (i % 2 === 0) return; // between rows
      for (const node of canvas.nodes) {
        if (node.y !== part.y1) continue;
        assert.ok(part.x1 < node.x || part.x1 > node.x + NODE.width, `line crosses ${node.card.id}`);
      }
    });
  }
});

test('cards without links sit under the trees, and need no heading on their own', () => {
  const { canvas, at } = layout(IDS, WIDE);
  for (const id of ['L1', 'L2', 'L3']) assert.ok(at.get(id)!.y > canvas.loose!.y);
  const alone = layout(['L1', 'L2'], []).canvas;
  assert.equal(alone.loose, null);
  assert.equal(alone.nodes[0].y, 0);
  assert.equal(layout([], []).canvas.nodes.length, 0);
});

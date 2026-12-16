// The phone's dependency tree. graph.js decides the order and what stands next
// to what; this turns its left-to-right map upright and puts every group, and
// the cards without links, on one canvas. Nothing is drawn here.

import { groupsOf, mapOf, type BoardCard, type BoardModel } from './graph.ts';

export const NODE = { width: 212, height: 116 };
const SIDE_GAP = 16;
const ROW_GAP = 60;
const TREE_GAP = 56;
const LABEL_HEIGHT = 32;

export interface TreeNode {
  card: BoardCard;
  x: number;
  y: number;
}

/** A link. Each part is one step down: a curve between rows, or a straight run past one. */
export interface TreeLine {
  before: string;
  after: string;
  parts: { x1: number; y1: number; x2: number; y2: number }[];
}

/** Two cards that go together, side by side. */
export interface TreeJoin {
  a: string;
  b: string;
  x1: number;
  x2: number;
  y: number;
}

export interface Tree {
  width: number;
  height: number;
  nodes: TreeNode[];
  lines: TreeLine[];
  joins: TreeJoin[];
}

export interface TreeCanvas extends Tree {
  /** Middle of the first tree, where the view starts when not everything fits. */
  startX: number;
  /** Where the cards without links begin, when there are both. */
  loose: { x: number; y: number } | null;
}

export function treeOf(model: BoardModel, cards: BoardCard[]): Tree {
  const map = mapOf(model, cards);
  const first = [...map.boxes.values()][0];
  const points = map.lines[0]?.points;
  const pitch = first.width + (points ? points[1][0] - points[0][0] : 0);
  // The map keeps cards and passing lines apart by their height. Stretching it
  // keeps them apart by the node's width.
  const stretch = (NODE.width + SIDE_GAP) / (first.height + 14);
  const across = (y: number) => y * stretch;
  const row = (x: number) => Math.round(x / pitch) * (NODE.height + ROW_GAP);

  const nodes = cards.map((card) => {
    const box = map.boxes.get(card.id)!;
    return { card, x: across(box.y + box.height / 2) - NODE.width / 2, y: row(box.x) };
  });
  const lines = map.lines.map(({ before, after, points: way }) => {
    // Points come as a right edge, then the next left edge: here a bottom, then a top.
    const turned = way.map(([x, y], i) => ({
      x: across(y),
      y: i % 2 ? row(x) : row(x - first.width) + NODE.height,
    }));
    return {
      before,
      after,
      parts: turned.slice(1).map((to, i) => ({ x1: turned[i].x, y1: turned[i].y, x2: to.x, y2: to.y })),
    };
  });
  const left = Math.min(...nodes.map((n) => n.x), ...lines.flatMap((l) => l.parts.map((p) => p.x1)));
  for (const node of nodes) node.x -= left;
  for (const line of lines) for (const part of line.parts) { part.x1 -= left; part.x2 -= left; }

  const at = new Map(nodes.map((node) => [node.card.id, node]));
  const joins = map.joins.map(({ a, b }) => {
    const from = at.get(a)!;
    return { a, b, x1: from.x + NODE.width, x2: at.get(b)!.x, y: from.y + NODE.height / 2 };
  });
  return {
    width: Math.max(...nodes.map((n) => n.x + NODE.width), ...lines.flatMap((l) => l.parts.map((p) => p.x2))),
    height: Math.max(...nodes.map((n) => n.y)) + NODE.height,
    nodes,
    lines,
    joins,
  };
}

/** Every tree on one canvas, in rows about as wide as the screen's shape asks for. */
export function canvasOf(model: BoardModel): TreeCanvas {
  const { linked, single } = groupsOf(model);
  const trees = linked.map((cards) => treeOf(model, cards));
  const space = trees.reduce((sum, t) => sum + (t.width + TREE_GAP) * (t.height + TREE_GAP), 0)
    + single.length * (NODE.width + SIDE_GAP) * (NODE.height + SIDE_GAP);
  const limit = Math.max(
    NODE.width * 2 + SIDE_GAP,
    Math.sqrt(space * 0.6),
    ...trees.map((tree) => tree.width),
  );

  const out: TreeCanvas = {
    width: 0, height: 0, nodes: [], lines: [], joins: [], loose: null,
    startX: trees.length ? trees[0].width / 2 : 0,
  };
  let x = 0;
  let y = 0;
  let tallest = 0;
  for (const tree of trees) {
    if (x > 0 && x + tree.width > limit) {
      x = 0;
      y += tallest + TREE_GAP;
      tallest = 0;
    }
    const dx = x;
    const dy = y;
    out.nodes.push(...tree.nodes.map((n) => ({ ...n, x: n.x + dx, y: n.y + dy })));
    out.lines.push(...tree.lines.map((line) => ({
      ...line,
      parts: line.parts.map((p) => ({ x1: p.x1 + dx, y1: p.y1 + dy, x2: p.x2 + dx, y2: p.y2 + dy })),
    })));
    out.joins.push(...tree.joins.map((j) => ({ ...j, x1: j.x1 + dx, x2: j.x2 + dx, y: j.y + dy })));
    out.width = Math.max(out.width, x + tree.width);
    tallest = Math.max(tallest, tree.height);
    x += tree.width + TREE_GAP;
  }
  out.height = y + tallest;

  if (single.length) {
    let top = 0;
    if (trees.length) {
      out.loose = { x: 0, y: out.height + TREE_GAP };
      top = out.loose.y + LABEL_HEIGHT;
    }
    const perRow = Math.max(2, Math.floor((limit + SIDE_GAP) / (NODE.width + SIDE_GAP)));
    single.forEach((card, i) => {
      const node = {
        card,
        x: (i % perRow) * (NODE.width + SIDE_GAP),
        y: top + Math.floor(i / perRow) * (NODE.height + SIDE_GAP),
      };
      out.nodes.push(node);
      out.width = Math.max(out.width, node.x + NODE.width);
      out.height = Math.max(out.height, node.y + NODE.height);
    });
    if (!trees.length) out.startX = out.width / 2;
  }
  return out;
}

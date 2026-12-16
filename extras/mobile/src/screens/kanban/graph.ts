// The one typed wrapper over extras/herdr-app/mods/hd-kanban/graph.js.
// Every rule about links, priority order and dependency order comes from there.

import * as raw from '../../../../herdr-app/mods/hd-kanban/graph.js';
import type { Board, CardSummary } from './types.ts';

export type BoardCard = CardSummary & { column: string; columnAt: number };

export interface BoardModel {
  cards: BoardCard[];
  byId: Map<string, BoardCard>;
  needs: [string, string][];
  together: [string, string][];
  step: Map<string, number>;
  waiting: Map<string, string[]>;
  holdsUp: Map<string, number>;
}

export interface MapBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface MapLine {
  before: string;
  after: string;
  points: [number, number][];
}

export interface MapJoin {
  a: string;
  b: string;
  x: number;
  from: number;
  to: number;
}

export interface BoardMap {
  width: number;
  height: number;
  boxes: Map<string, MapBox>;
  lines: MapLine[];
  joins: MapJoin[];
}

interface RawGraph {
  PRIORITIES: readonly string[];
  rankOf(card: Pick<CardSummary, 'priority'>): number;
  readBoard(board: Board): BoardModel;
  linkedTo(model: BoardModel, id: string): Set<string>;
  inPriority(model: BoardModel, rank: number): BoardCard[];
  groupsOf(model: BoardModel): { linked: BoardCard[][]; single: BoardCard[] };
  mapOf(model: BoardModel, cards: BoardCard[]): BoardMap;
}

const graph = raw as unknown as RawGraph;

export const PRIORITIES = graph.PRIORITIES;

export function rankOf(card: Pick<CardSummary, 'priority'>): number {
  return graph.rankOf(card);
}

export function readBoard(board: Board): BoardModel {
  return graph.readBoard(board);
}

export function linkedTo(model: BoardModel, id: string): Set<string> {
  return graph.linkedTo(model, id);
}

export function inPriority(model: BoardModel, rank: number): BoardCard[] {
  return graph.inPriority(model, rank);
}

export function groupsOf(model: BoardModel): { linked: BoardCard[][]; single: BoardCard[] } {
  return graph.groupsOf(model);
}

export function mapOf(model: BoardModel, cards: BoardCard[]): BoardMap {
  return graph.mapOf(model, cards);
}

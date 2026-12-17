import { rd } from '../../ui/tokens.ts';

export type MachineKind = 'laptop' | 'desk';

/** Column colours from the mock: Done white, the first open column slate, others teal. */
export function columnColor(column: { done: boolean }, index: number): string {
  if (column.done) return rd.done;
  if (index === 0) return rd.todo;
  return rd.inProgress;
}

export function cardCountText(count: number): string {
  return count === 1 ? '1 card' : `${count} cards`;
}

/** The mock's machine icon: darwin machines are laptops, everything else a desk. */
export function machineKind(platform: string | null | undefined): MachineKind {
  return String(platform ?? '').toLowerCase() === 'darwin' ? 'laptop' : 'desk';
}

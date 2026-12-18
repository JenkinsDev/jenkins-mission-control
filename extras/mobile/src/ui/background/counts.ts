// The agents' states that colour the background, counted the way Home counts them.
// Kept free of React and Skia so node tests can import it.
import type { InboxSnapshot, InboxStatus } from '../../core/inbox.ts';
import { agentKey } from '../../screens/callouts/agents.ts';

export type StateKey = 'needs' | 'stalled' | 'read' | 'running';

/** Home's section order. Shares, colours and Lanterns all follow it. */
export const STATE_ORDER: readonly StateKey[] = ['needs', 'stalled', 'read', 'running'];

export type StateCounts = Record<StateKey, number>;

export interface LanternAgent {
  key: string;
  state: StateKey;
}

export interface BackgroundCounts {
  counts: StateCounts;
  /** Up to MAX_LANTERNS agents for Lanterns, in the order Needs you, Stalled, To read, Running. */
  agents: LanternAgent[];
}

export const MAX_LANTERNS = 8;

function stateOf(status: InboxStatus): StateKey | null {
  if (status === 'blocked') return 'needs';
  if (status === 'stalled') return 'stalled';
  if (status === 'done') return 'read';
  if (status === 'working') return 'running';
  return null;
}

/**
 * Counts every agent on every machine once, as Home does. Agents on a machine that is
 * offline are left out until it is back, and idle agents aren't counted.
 */
export function countStates(inbox: InboxSnapshot): BackgroundCounts {
  const counts: StateCounts = { needs: 0, stalled: 0, read: 0, running: 0 };
  const byState: Record<StateKey, LanternAgent[]> = { needs: [], stalled: [], read: [], running: [] };
  const seen = new Set<string>();

  for (const section of inbox.sections) {
    for (const card of section.cards) {
      if (card.offline) continue;
      const key = agentKey(card.environment, card.address);
      if (seen.has(key)) continue;
      seen.add(key);
      const state = stateOf(card.status);
      if (!state) continue;
      counts[state] += 1;
      byState[state].push({ key, state });
    }
  }

  const agents = STATE_ORDER.flatMap((state) => byState[state]).slice(0, MAX_LANTERNS);
  return { counts, agents };
}

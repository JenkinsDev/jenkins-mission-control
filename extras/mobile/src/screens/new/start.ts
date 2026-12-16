import type { AgentStartParams, AgentStartResult } from '../../core/protocol.ts';
import { errorMessage, mayHaveStarted, startOutcome } from './rules.ts';

export type StartResult =
  | { kind: 'opened'; terminal: string }
  | { kind: 'unsent'; terminal: string; reason: string | null }
  | { kind: 'timeout' }
  | { kind: 'failed'; message: string };

export type StartRequest = (params: AgentStartParams) => Promise<AgentStartResult>;

export interface StartRunner {
  readonly busy: boolean;
  /** Resolves to null when a start is already in flight. */
  start(params: AgentStartParams): Promise<StartResult | null>;
}

export function createStartRunner(request: StartRequest): StartRunner {
  let busy = false;
  return {
    get busy() {
      return busy;
    },
    async start(params: AgentStartParams): Promise<StartResult | null> {
      if (busy) return null;
      busy = true;
      try {
        const result = await request(params);
        const outcome = startOutcome(result);
        if (outcome.kind === 'unsent') {
          return { kind: 'unsent', terminal: outcome.terminal, reason: outcome.reason };
        }
        return { kind: 'opened', terminal: outcome.terminal };
      } catch (err) {
        if (mayHaveStarted(err)) return { kind: 'timeout' };
        return { kind: 'failed', message: errorMessage(err) };
      } finally {
        busy = false;
      }
    },
  };
}

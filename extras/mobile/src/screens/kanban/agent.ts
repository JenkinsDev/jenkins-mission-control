import type { Status } from '../../ui/index';
import type { Terminal } from '../../core/protocol.ts';

export interface AgentView {
  address: string;
  name: string;
  status: Status;
  live: boolean;
}

export function terminalMap(terminals: Terminal[] | undefined): Map<string, Terminal> {
  return new Map((terminals ?? []).map((terminal) => [terminal.address, terminal]));
}

export function statusOf(terminal: Terminal): Status {
  if (terminal.status === 'error') return 'blocked';
  if (terminal.status === 'blocked') return 'blocked';
  if (terminal.status === 'working') return 'working';
  if (terminal.status === 'done') return 'done';
  return 'idle';
}

export function agentView(
  address: string | null,
  terminals: Map<string, Terminal>,
): AgentView | null {
  if (!address) return null;
  const terminal = terminals.get(address);
  if (!terminal) {
    return { address, name: address, status: 'idle', live: false };
  }
  return {
    address,
    name: terminal.name || terminal.title || address,
    status: statusOf(terminal),
    live: true,
  };
}

/** What a board card shows for its agent: the terminal's title, message and status. */
export interface CardAgent {
  address: string;
  title: string;
  message: string | null;
  status: Terminal['status'];
  live: boolean;
}

export function cardAgent(
  address: string | null,
  terminals: Map<string, Terminal>,
): CardAgent | null {
  if (!address) return null;
  const terminal = terminals.get(address);
  if (!terminal) {
    return { address, title: address, message: null, status: null, live: false };
  }
  return {
    address,
    title: terminal.title || terminal.name || address,
    message: terminal.message ?? null,
    status: terminal.status,
    live: true,
  };
}

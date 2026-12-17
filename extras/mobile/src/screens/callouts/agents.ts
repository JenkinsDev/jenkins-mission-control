// The pure part of the agent lookup, kept free of React so node tests can import it.
import type { InboxStatus } from '../../core/index.ts';
import { spaceMarkColors } from '../../ui/theme.ts';

export interface AgentView {
  key: string;
  machineId: string;
  machineName: string;
  address: string;
  present: boolean;
  title: string;
  program: string | null;
  spaceId: string | null;
  spaceName: string;
  spaceColor: string;
  status: InboxStatus | null;
  message: string | null;
  since: number | null;
  tabName: string;
  offline: boolean;
}

export type AgentIndex = Map<string, AgentView>;

export function agentKey(machineId: string, address: string): string {
  return `${machineId}\u0000${address}`;
}

export function lookupAgent(
  index: AgentIndex,
  machineId: string,
  address: string,
  machineName: string,
): AgentView {
  const found = index.get(agentKey(machineId, address));
  if (found) return found;
  return {
    key: agentKey(machineId, address),
    machineId,
    machineName,
    address,
    present: false,
    title: address,
    program: null,
    spaceId: null,
    spaceName: '',
    // The colour resolveSpaceColor gives a space with no colour.
    spaceColor: spaceMarkColors.ansi6,
    status: null,
    message: null,
    since: null,
    tabName: '',
    offline: false,
  };
}

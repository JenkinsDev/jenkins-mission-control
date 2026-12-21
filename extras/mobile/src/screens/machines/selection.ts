import { useCallback, useMemo } from 'react';

import { useCore, useEnvironments, useInbox } from '../../app/hooks.ts';
import {
  resolveMachineChoice,
  setMachineChoice,
  useMachineChoice,
} from '../../app/machine-store.ts';
import { machineIcon } from '../spaces/model.ts';

export type MachineKind = 'laptop' | 'desk';

export interface MachineOption {
  id: string;
  name: string;
  online: boolean;
  kind: MachineKind;
}

export interface MachineSelection {
  machines: MachineOption[];
  /** The paired machine id, or null for All. */
  choice: string | null;
  kinds: ReadonlyMap<string, MachineKind>;
  choose(id: string | null): void;
}

/** The paired machines with their live names, online state and icon kind. */
export function useMachineSelection(): MachineSelection {
  const environments = useEnvironments();
  const inbox = useInbox();
  const core = useCore();
  const stored = useMachineChoice();

  const machines = useMemo(
    () =>
      environments.map((environment) => {
        const inboxMachine = inbox.machines.find((machine) => machine.id === environment.id);
        const snapshot = core.connection(environment.id)?.getSnapshot() ?? null;
        const platform =
          snapshot?.environment?.platform ?? snapshot?.state?.environment?.platform ?? null;
        return {
          id: environment.id,
          name:
            inboxMachine?.name ??
            snapshot?.environment.name ??
            (environment.name || environment.id),
          online: inboxMachine
            ? inboxMachine.status === 'online'
            : snapshot?.status === 'online',
          kind: machineIcon(platform),
        };
      }),
    [core, environments, inbox.machines],
  );

  const choice = resolveMachineChoice(
    stored,
    machines.map((machine) => machine.id),
  );
  const kinds = useMemo(
    () => new Map(machines.map((machine) => [machine.id, machine.kind] as const)),
    [machines],
  );
  const choose = useCallback((id: string | null) => setMachineChoice(id), []);

  return { machines, choice, kinds, choose };
}

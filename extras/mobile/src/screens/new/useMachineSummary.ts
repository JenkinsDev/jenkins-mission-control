import { useCallback, useSyncExternalStore } from 'react';

import { useCore, useEnvironments } from '../../app/hooks.ts';
import type { Connection, ConnectionStatus } from '../../core/connection.ts';
import { machineSummary } from './rules.ts';
import { useNow } from './useNow.ts';

export interface MachineSummary {
  status: ConnectionStatus;
  detail: string;
}

function summaryKey(connection: Connection | null, now: number): string {
  const snapshot = connection?.getSnapshot() ?? null;
  const status: ConnectionStatus = snapshot?.status ?? 'offline';
  const detail = machineSummary(
    {
      status,
      state: snapshot?.state ?? null,
      seenAt: snapshot?.seenAt ?? null,
    },
    now,
  );
  return `${status}\u0000${detail}`;
}

export function useMachineSummary(id: string): MachineSummary {
  const core = useCore();
  useEnvironments();
  const now = useNow();
  const connection = core.connection(id);
  const subscribe = useCallback(
    (listener: () => void) => connection?.subscribe(listener) ?? (() => {}),
    [connection],
  );
  const getSnapshot = useCallback(() => summaryKey(connection, now), [connection, now]);
  const key = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const split = key.indexOf('\u0000');
  return {
    status: key.slice(0, split) as ConnectionStatus,
    detail: key.slice(split + 1),
  };
}

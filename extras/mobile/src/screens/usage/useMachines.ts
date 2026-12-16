import { useCallback, useRef, useSyncExternalStore } from 'react';

import { useCore, useEnvironments } from '../../app/hooks';
import type { ConnectionStatus } from '../../core/connection.ts';

export interface MachineSummary {
  id: string;
  name: string;
  status: ConnectionStatus;
  seenAt: number | null;
  platform: string | null;
}

interface Cache {
  key: string;
  signature: string;
  value: MachineSummary[];
}

export function useMachineSummaries(): MachineSummary[] {
  const core = useCore();
  const environments = useEnvironments();
  const environmentsRef = useRef(environments);
  environmentsRef.current = environments;
  const key = environments.map((env) => `${env.id}\u0001${env.url}`).join('\u0000');
  const cache = useRef<Cache>({ key: '', signature: '', value: [] });

  const subscribe = useCallback(
    (listener: () => void) => {
      const unsubscribers = environmentsRef.current.map(
        (env) => core.connection(env.id)?.subscribe(listener) ?? (() => {}),
      );
      return () => {
        for (const unsubscribe of unsubscribers) unsubscribe();
      };
    },
    [core, key],
  );

  const getSnapshot = useCallback(() => {
    const next = environmentsRef.current.map((env): MachineSummary => {
      const snapshot = core.connection(env.id)?.getSnapshot() ?? null;
      const status = snapshot?.status ?? 'offline';
      return {
        id: env.id,
        name: snapshot?.environment?.name || env.name,
        status,
        seenAt: status === 'offline' ? (snapshot?.seenAt ?? null) : null,
        platform: snapshot?.environment?.platform ?? null,
      };
    });
    const signature = next
      .map((item) => [item.id, item.name, item.status, item.seenAt ?? 0, item.platform ?? ''].join('\u0001'))
      .join('\u0000');
    const current = cache.current;
    if (current.key === key && current.signature === signature) return current.value;
    cache.current = { key, signature, value: next };
    return next;
  }, [core, key]);

  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

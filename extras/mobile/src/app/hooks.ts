import { createContext, useCallback, useContext, useMemo, useSyncExternalStore } from 'react';

import type {
  CalloutsSnapshot,
  ChatView,
  ConnectionSnapshot,
  Core,
  EnvironmentRecord,
  InboxSnapshot,
  KanbanSnapshot,
  OutboxItem,
  UsageSnapshot,
} from '../core/index.ts';
import { answerMessage } from '../core/index.ts';

export const CoreContext = createContext<Core | null>(null);

export function useCore(): Core {
  const core = useContext(CoreContext);
  if (!core) throw new Error('useCore needs a CoreContext provider');
  return core;
}

export function useInbox(): InboxSnapshot {
  const { inbox } = useCore();
  return useSyncExternalStore(inbox.subscribe, inbox.getSnapshot);
}

/** Paired machines, in the order they were added. */
export function useEnvironments(): EnvironmentRecord[] {
  const { environments } = useCore();
  return useSyncExternalStore(environments.subscribe, environments.getSnapshot).environments;
}

/** One machine's status and its last known spaces, terminals and starters. */
export function useConnection(id: string | null): ConnectionSnapshot | null {
  const core = useCore();
  // A changed address replaces the connection, so follow the machine list too.
  useEnvironments();
  const connection = id === null ? null : core.connection(id);
  const subscribe = useCallback(
    (listener: () => void) => connection?.subscribe(listener) ?? (() => {}),
    [connection],
  );
  return useSyncExternalStore(subscribe, () => connection?.getSnapshot() ?? null);
}

/** An open chat by its key, or null. Opening and closing it is the screen's job. */
export function useChat(key: string | null): ChatView | null {
  const { chats } = useCore();
  const { chats: open } = useSyncExternalStore(chats.subscribe, chats.getSnapshot);
  return key === null ? null : (open[key] ?? null);
}

/** Every unsent message. Filter by environment and terminal. */
export function useOutbox(): OutboxItem[] {
  const { outbox } = useCore();
  return useSyncExternalStore(outbox.subscribe, outbox.getSnapshot).items;
}

export function useUsage(): UsageSnapshot {
  const { usage } = useCore();
  return useSyncExternalStore(usage.subscribe, usage.getSnapshot);
}

export function useKanban(): KanbanSnapshot {
  const { kanban } = useCore();
  return useSyncExternalStore(kanban.subscribe, kanban.getSnapshot);
}

export function useCallouts(): CalloutsSnapshot {
  const { callouts } = useCore();
  return useSyncExternalStore(callouts.subscribe, callouts.getSnapshot);
}

export function useCalloutActions(): {
  answer(machineId: string, id: number, answer: string): Promise<void>;
  close(machineId: string, id: number): Promise<void>;
  markRead(machineId: string, id: number): Promise<void>;
} {
  const { callouts, outbox } = useCore();
  return useMemo(
    () => ({
      // The kanban server only stores the answer, so it is also sent to the agent's
      // chat, as the desktop inbox does.
      answer: async (machineId: string, id: number, answer: string) => {
        await callouts.answer(machineId, id, answer);
        const callout = callouts
          .getSnapshot()
          .machines.find((machine) => machine.machineId === machineId)
          ?.callouts.find((entry) => entry.id === id);
        if (!callout) return;
        outbox.enqueue({
          environment: machineId,
          terminal: callout.agent,
          text: answerMessage(callout, answer),
        });
      },
      close: (machineId: string, id: number) => callouts.close(machineId, id),
      markRead: (machineId: string, id: number) => callouts.markRead(machineId, id),
    }),
    [callouts, outbox],
  );
}

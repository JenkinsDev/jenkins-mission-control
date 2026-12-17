import { useCallback, useRef, useSyncExternalStore } from "react";

import { useCore, useEnvironments } from "../../app/hooks";
import { terminalLabel } from "./text";

export interface TerminalIdentity {
  label: string;
  program: string | null;
}

/**
 * Looks up one terminal on a machine. The store snapshot is cached by value, so
 * state updates that don't change the label or program don't re-render.
 */
export function useTerminalLabel(
  environment: string,
  address: string,
): TerminalIdentity {
  const core = useCore();
  // A changed machine address replaces the connection, so follow the list too.
  useEnvironments();
  const connection = core.connection(environment);
  const cacheRef = useRef<{
    connection: unknown;
    address: string;
    value: TerminalIdentity;
  } | null>(null);

  const getSnapshot = () => {
    const state = connection?.getSnapshot().state ?? null;
    const terminal = address
      ? state?.terminals.find((entry) => entry.address === address)
      : undefined;
    const value: TerminalIdentity = {
      label: terminalLabel(terminal, address),
      program: terminal?.program ?? null,
    };
    const cached = cacheRef.current;
    if (
      cached &&
      cached.connection === connection &&
      cached.address === address &&
      cached.value.label === value.label &&
      cached.value.program === value.program
    ) {
      return cached.value;
    }
    cacheRef.current = { connection, address, value };
    return value;
  };

  const subscribe = useCallback(
    (listener: () => void) => connection?.subscribe(listener) ?? (() => {}),
    [connection],
  );

  return useSyncExternalStore(subscribe, getSnapshot);
}

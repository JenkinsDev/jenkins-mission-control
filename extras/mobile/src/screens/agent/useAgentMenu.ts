import { useCallback, useEffect, useRef, useState } from "react";

import type { WaitingMenu } from "../../core/protocol.ts";
import type { useCore } from "../../app/hooks";
import { errorMessage } from "./text";

/** The screen can change without an event, for instance when it is answered at the desk. */
const CHECK_MS = 1500;

/** Follows the menu of a blocked agent while its page is open. */
export function useAgentMenu(
  core: ReturnType<typeof useCore>,
  environment: string,
  terminal: string,
  active: boolean,
) {
  const [menu, setMenu] = useState<WaitingMenu | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const choosing = useRef(false);

  useEffect(() => {
    if (!active) {
      setMenu(null);
      setError(null);
      return;
    }
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = async () => {
      try {
        const handle = core.connection(environment);
        if (handle && !choosing.current) {
          const result = (await handle.request("agent.menu", { terminal })) as {
            menu: WaitingMenu | null;
          };
          if (stopped) return;
          if (!choosing.current) {
            setMenu((current) => (current?.id === result.menu?.id ? current : result.menu));
          }
        }
      } catch {
        // An older bridge doesn't know the method, and the key buttons stay in place.
      }
      if (!stopped) timer = setTimeout(check, CHECK_MS);
    };
    void check();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [core, environment, terminal, active]);

  const choose = useCallback(
    async (picks: string[], text?: string) => {
      const handle = core.connection(environment);
      if (!menu || choosing.current) return;
      if (!handle) {
        setError("Not connected");
        return;
      }
      choosing.current = true;
      setBusy(true);
      setError(null);
      try {
        const result = (await handle.request("agent.choose", {
          terminal,
          menu: menu.id,
          picks,
          text,
        })) as { chosen: boolean; menu: WaitingMenu | null };
        setMenu(result.menu);
        if (!result.chosen && result.menu) setError("The question changed. Check it and answer again.");
      } catch (err) {
        setError(`Couldn't send the answer: ${errorMessage(err)}`);
      } finally {
        choosing.current = false;
        setBusy(false);
      }
    },
    [core, environment, terminal, menu],
  );

  return { menu, busy, error, choose };
}

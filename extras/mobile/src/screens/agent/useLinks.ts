import { useCallback, useEffect, useState } from "react";
import { Linking } from "react-native";

import { useCore } from "../../app/hooks";
import { useNav } from "../../app/routes";
import { connectionHasFeature, splitTerminalKey } from "../../core/index.ts";
import { classifyLink } from "./links.ts";

export interface LinkOpener {
  onLink: (url: string) => void;
  message: string | null;
}

export function useLinks(chatKey: string): LinkOpener {
  const core = useCore();
  const nav = useNav();
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    setMessage(null);
  }, [chatKey]);

  const onLink = useCallback(
    (url: string) => {
      const target = classifyLink(url);
      if (target.kind === "none") return;
      if (target.kind === "web" || target.kind === "mail") {
        setMessage(null);
        Linking.openURL(target.url).catch(() => {});
        return;
      }
      const parts = splitTerminalKey(chatKey);
      if (!parts) return;
      const connection = core.connection(parts.environment);
      const machineName =
        connection?.getSnapshot().environment.name ??
        core.environments.get(parts.environment)?.name ??
        parts.environment;
      if (target.kind === "file") {
        if (!connectionHasFeature(connection, "file")) {
          setMessage(`Update the bridge on ${machineName} to open this.`);
          return;
        }
        setMessage(null);
        nav.file({
          environment: parts.environment,
          terminal: parts.terminal,
          path: target.path,
          line: target.line,
        });
        return;
      }
      if (!connectionHasFeature(connection, "web")) {
        setMessage(`Update the bridge on ${machineName} to open this.`);
        return;
      }
      setMessage(null);
      nav.web({
        environment: parts.environment,
        port: target.port,
        path: target.path,
      });
    },
    [chatKey, core, nav],
  );

  return { onLink, message };
}

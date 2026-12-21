import type { Storage } from "./storage.ts";

export type AlertKind = "needs_you" | "finished" | "decision" | "note";

export interface Alert {
  id: string;
  kind: AlertKind;
  terminal: string | null;
  callout: number | null;
  name: string;
  title: string | null;
  since: number;
}

export interface AlertsAnswer {
  environment: { id: string; name: string };
  alerts: Alert[];
}

export interface PostAction {
  machineId: string;
  machineName: string;
  alert: Alert;
  sound: boolean;
  tag: string;
}

export interface AlertActions {
  post: PostAction[];
  clear: string[];
}

export interface AlertsLedger {
  apply(
    machineId: string,
    answer: AlertsAnswer,
    opts?: { suppress?: { terminal?: string } },
  ): AlertActions;
  forget(machineId: string): AlertActions;
  known(machineId: string): boolean;
}

const seenKey = (machineId: string) => `mc.alerts.${machineId}`;

export function alertTag(machineId: string, alertId: string): string {
  return `${machineId}|${alertId}`;
}

export function alertSound(kind: AlertKind): boolean {
  return kind === "needs_you" || kind === "decision";
}

export function createAlertsLedger(storage: Storage): AlertsLedger {
  function load(machineId: string): string[] | null {
    const raw = storage.getItem(seenKey(machineId));
    if (raw === null) return null;
    try {
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed)) return null;
      if (!parsed.every((id): id is string => typeof id === "string")) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  function apply(
    machineId: string,
    answer: AlertsAnswer,
    opts?: { suppress?: { terminal?: string } },
  ): AlertActions {
    const currentIds = [...new Set(answer.alerts.map((alert) => alert.id))];
    const seen = load(machineId);
    if (seen === null) {
      storage.setItem(seenKey(machineId), JSON.stringify(currentIds));
      return { post: [], clear: [] };
    }

    const seenSet = new Set(seen);
    const currentSet = new Set(currentIds);
    const post: PostAction[] = [];
    const clear: string[] = [];
    const suppressTerminal = opts?.suppress?.terminal;

    for (const alert of answer.alerts) {
      if (seenSet.has(alert.id)) continue;
      seenSet.add(alert.id);
      if (suppressTerminal !== undefined && alert.terminal === suppressTerminal) continue;
      post.push({
        machineId,
        machineName: answer.environment.name,
        alert,
        sound: alertSound(alert.kind),
        tag: alertTag(machineId, alert.id),
      });
    }

    for (const id of seenSet) {
      if (currentSet.has(id)) continue;
      seenSet.delete(id);
      clear.push(alertTag(machineId, id));
    }

    storage.setItem(seenKey(machineId), JSON.stringify([...seenSet]));
    return { post, clear };
  }

  function forget(machineId: string): AlertActions {
    const seen = load(machineId);
    storage.removeItem(seenKey(machineId));
    if (seen === null) return { post: [], clear: [] };
    return {
      post: [],
      clear: [...new Set(seen)].map((id) => alertTag(machineId, id)),
    };
  }

  function known(machineId: string): boolean {
    return load(machineId) !== null;
  }

  return { apply, forget, known };
}

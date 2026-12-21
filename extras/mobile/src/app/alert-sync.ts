import type { Alert, AlertActions, AlertsAnswer, AlertsLedger, PostAction } from '../core/alerts.ts';

/** How long one machine's GET /alerts may take before the check gives up. */
export const ALERTS_TIMEOUT_MS = 25_000;

export type AlertsFetch = (
  url: string,
  init: { headers: Record<string, string>; signal: AbortSignal },
) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

export interface AlertMachine {
  url: string;
  token: string | null;
}

export interface AlertNotifier {
  post(action: PostAction): Promise<void>;
  clear(tag: string): Promise<void>;
}

export interface AlertSyncOptions {
  ledger: AlertsLedger;
  fetch: AlertsFetch;
  notifier: AlertNotifier;
  /** The machine's saved address and token, or null when it isn't paired. */
  machine(id: string): AlertMachine | null;
  /** The agent open on screen right now, so it gets no notification. */
  openAgent?(): { environment: string; terminal: string } | null;
  timeoutMs?: number;
}

export type AlertCheckResult = 'checked' | 'forgotten' | 'failed' | 'unknown';

export interface AlertSync {
  check(machineId: string): Promise<AlertCheckResult>;
  forget(machineId: string): Promise<void>;
}

export function alertsUrl(url: string): string {
  return `${url.trim().replace(/\/+$/, '')}/alerts`;
}

function isAlert(value: unknown): value is Alert {
  if (!value || typeof value !== 'object') return false;
  const alert = value as Record<string, unknown>;
  return (
    typeof alert.id === 'string' &&
    typeof alert.kind === 'string' &&
    typeof alert.name === 'string' &&
    (alert.terminal === null || typeof alert.terminal === 'string') &&
    (alert.callout === null || typeof alert.callout === 'number') &&
    (alert.title === null || typeof alert.title === 'string')
  );
}

/** The bridge's answer, or null when it isn't one. Unknown alert kinds are left out. */
export function parseAlertsAnswer(value: unknown): AlertsAnswer | null {
  if (!value || typeof value !== 'object') return null;
  const answer = value as Record<string, unknown>;
  const environment = answer.environment as Record<string, unknown> | null | undefined;
  if (!environment || typeof environment.id !== 'string' || typeof environment.name !== 'string') {
    return null;
  }
  if (!Array.isArray(answer.alerts)) return null;
  const kinds = new Set(['needs_you', 'finished', 'decision', 'note']);
  const alerts = answer.alerts.filter((alert): alert is Alert => isAlert(alert) && kinds.has(alert.kind));
  return { environment: { id: environment.id, name: environment.name }, alerts };
}

/**
 * Asks one machine what is open and posts or clears the phone's notifications to match.
 * Checks of the same machine run one after another, so a push and the app opening never
 * post the same alert twice.
 */
export function createAlertSync(options: AlertSyncOptions): AlertSync {
  const timeoutMs = options.timeoutMs ?? ALERTS_TIMEOUT_MS;
  const queues = new Map<string, Promise<unknown>>();

  function queued<T>(machineId: string, run: () => Promise<T>): Promise<T> {
    const previous = queues.get(machineId) ?? Promise.resolve();
    const next = previous.then(run, run);
    const tail = next.catch(() => {});
    queues.set(machineId, tail);
    void tail.then(() => {
      if (queues.get(machineId) === tail) queues.delete(machineId);
    });
    return next;
  }

  async function act(actions: AlertActions): Promise<void> {
    for (const tag of actions.clear) {
      await options.notifier.clear(tag).catch(() => {});
    }
    for (const action of actions.post) {
      await options.notifier.post(action).catch(() => {});
    }
  }

  async function request(machine: AlertMachine): Promise<{ status: number; body: unknown } | null> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await options.fetch(alertsUrl(machine.url), {
        headers: { Authorization: `Bearer ${machine.token ?? ''}` },
        signal: controller.signal,
      });
      if (!response.ok) return { status: response.status, body: null };
      return { status: response.status, body: await response.json() };
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  function check(machineId: string): Promise<AlertCheckResult> {
    return queued(machineId, async () => {
      const machine = options.machine(machineId);
      if (!machine) return 'unknown';
      const result = await request(machine);
      if (!result) return 'failed';
      if (result.status === 401) {
        await act(options.ledger.forget(machineId));
        return 'forgotten';
      }
      const answer = result.body === null ? null : parseAlertsAnswer(result.body);
      if (!answer) return 'failed';
      const open = options.openAgent?.() ?? null;
      const suppress = open && open.environment === machineId ? { terminal: open.terminal } : undefined;
      await act(options.ledger.apply(machineId, answer, suppress ? { suppress } : undefined));
      return 'checked';
    });
  }

  function forget(machineId: string): Promise<void> {
    return queued(machineId, () => act(options.ledger.forget(machineId)));
  }

  return { check, forget };
}

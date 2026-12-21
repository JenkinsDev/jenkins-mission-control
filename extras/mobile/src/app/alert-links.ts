import type { PostAction } from '../core/alerts.ts';

export type AlertLink =
  | { kind: 'agent'; environment: string; terminal: string }
  | { kind: 'callouts'; environment: string; callout: string };

export const NEEDS_YOU_CHANNEL = 'needs-you';
export const UPDATES_CHANNEL = 'updates';

export interface AlertContent {
  title: string;
  body: string;
  channel: string;
  link: string | null;
  /** Kept on the notification so opening an agent can find and clear it. */
  data: { link: string | null; environment: string; terminal: string | null };
}

/** The link a tap on this alert opens, or null when the alert names nothing to open. */
export function alertLink(action: PostAction): string | null {
  const { alert, machineId } = action;
  const environment = encodeURIComponent(machineId);
  if (alert.terminal !== null && (alert.kind === 'needs_you' || alert.kind === 'finished')) {
    return `missioncontrol://agent?environment=${environment}&terminal=${encodeURIComponent(alert.terminal)}`;
  }
  if (alert.callout !== null && (alert.kind === 'decision' || alert.kind === 'note')) {
    return `missioncontrol://callouts?environment=${environment}&callout=${encodeURIComponent(String(alert.callout))}`;
  }
  return null;
}

/** What the notification says once the phone is unlocked. */
export function alertContent(action: PostAction): AlertContent {
  const { alert, machineName } = action;
  const link = alertLink(action);
  const channel = action.sound ? NEEDS_YOU_CHANNEL : UPDATES_CHANNEL;
  const data = { link, environment: action.machineId, terminal: alert.terminal };
  switch (alert.kind) {
    case 'needs_you':
      return { title: `${alert.name} needs you`, body: `On ${machineName}`, channel, link, data };
    case 'finished':
      return { title: `${alert.name} finished`, body: `On ${machineName}`, channel, link, data };
    case 'decision':
      return {
        title: alert.title || 'A decision is waiting',
        body: `Decision from ${alert.name} on ${machineName}`,
        channel,
        link,
        data,
      };
    case 'note':
      return {
        title: alert.title || 'A note from an agent',
        body: `Note from ${alert.name} on ${machineName}`,
        channel,
        link,
        data,
      };
  }
}

function queryOf(rest: string): Map<string, string> {
  const params = new Map<string, string>();
  const query = rest.split('#')[0];
  for (const part of query.split('&')) {
    if (!part) continue;
    const eq = part.indexOf('=');
    const key = eq < 0 ? part : part.slice(0, eq);
    const raw = eq < 0 ? '' : part.slice(eq + 1);
    try {
      params.set(decodeURIComponent(key), decodeURIComponent(raw.replace(/\+/g, ' ')));
    } catch {
      return new Map();
    }
  }
  return params;
}

/** Reads an agent or callouts link from a notification. Anything else is null. */
export function parseAlertLink(url: string): AlertLink | null {
  const match = /^missioncontrol:\/\/(agent|callouts)\/?(?:\?(.*))?$/i.exec(url.trim());
  if (!match) return null;
  const params = queryOf(match[2] ?? '');
  const environment = params.get('environment');
  if (!environment) return null;
  if (match[1].toLowerCase() === 'agent') {
    const terminal = params.get('terminal');
    return terminal ? { kind: 'agent', environment, terminal } : null;
  }
  const callout = params.get('callout');
  return callout ? { kind: 'callouts', environment, callout } : null;
}

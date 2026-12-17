import type { UsageLimit, UsageMachine, UsageMeter } from '../../core/usage.ts';
import type { ChipItem } from '../../ui/Chips.tsx';

const TOOL_LABELS: Record<string, string> = {
  claude: 'Claude',
  codex: 'Codex',
  antigravity: 'Antigravity',
  'opencode-go': 'OpenCode Go',
};

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export function toolLabel(tool: string): string {
  const key = String(tool ?? '').toLowerCase();
  return TOOL_LABELS[key] ?? (tool ? tool : 'Unknown');
}

export function toolIcon(tool: string): string {
  const key = String(tool ?? '').toLowerCase();
  return key === 'opencode-go' ? 'opencode' : key;
}

function capitalize(value: string): string {
  if (!value) return value;
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export function meterTitle(meter: Pick<UsageMeter, 'tool' | 'plan'>): string {
  const name = toolLabel(meter.tool);
  const plan = (meter.plan ?? '').trim();
  // Some plans already carry the tool's name, such as "Claude Team".
  if (plan.toLowerCase().startsWith(name.toLowerCase())) return capitalize(plan);
  return plan ? `${name} ${capitalize(plan)}` : name;
}

export function machinesLabel(machines: UsageMachine[]): string {
  if (machines.length === 0) return '';
  if (machines.length === 1) return machines[0].name;
  return `${machines.length} machines`;
}

export function ageText(at: number | null, now: number): string {
  if (typeof at !== 'number' || !Number.isFinite(at)) return '';
  const seconds = Math.max(0, (now - at) / 1000);
  if (seconds < 60) return 'now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  return `${Math.floor(seconds / 86400)}d ago`;
}

function timeLabel(ts: number): string {
  const date = new Date(ts);
  const rawHour = date.getHours();
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const suffix = rawHour >= 12 ? 'PM' : 'AM';
  const hour = rawHour % 12 || 12;
  return `${hour}:${minutes} ${suffix}`;
}

export function resetLabel(resetsAt: number | null, now: number): string | null {
  if (typeof resetsAt !== 'number' || !Number.isFinite(resetsAt)) return null;
  const delta = resetsAt - now;
  if (delta <= 0) return 'now';
  const date = new Date(resetsAt);
  if (delta < 24 * 3600 * 1000) return `at ${timeLabel(resetsAt)}`;
  if (delta < 7 * 24 * 3600 * 1000) return `on ${WEEKDAYS[date.getDay()]}`;
  return `on ${MONTHS[date.getMonth()]} ${date.getDate()}`;
}

export function limitLabel(name: string): string {
  const text = (name ?? '').trim();
  if (!text) return 'Limit';
  const key = text.toLowerCase();
  if (key === '5-hour' || key === '5 hour' || key === '5h') return 'This session';
  if (key === 'weekly' || key === 'week') return 'This week';
  if (key === 'monthly' || key === 'month') return 'This month';
  const match = text.match(/\b(5[- ]?hours?|5h|weekly|week|monthly|month|daily|day)\b/i);
  if (!match) return text;
  const windows: Record<string, string> = { '5': '5 hours', w: 'Week', m: 'Month', d: 'Day' };
  const window = windows[match[1][0].toLowerCase()] ?? match[1];
  const family = text
    .replace(match[0], '')
    .replace(/\bmodels?\b/i, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/ and /, ' + ');
  return family ? `${family} · ${window}` : window;
}

export interface MeterNote {
  title: string;
  detail: string | null;
}

export function meterNote(
  meter: Pick<UsageMeter, 'tool' | 'state' | 'error'>,
): MeterNote | null {
  if (meter.state === 'no-limits') return { title: 'No subscription limits', detail: null };
  if (meter.state === 'no-access') {
    if (String(meter.tool ?? '').toLowerCase() === 'opencode-go') {
      return { title: 'Add a key', detail: 'See extras/herdr-usage/README.md' };
    }
    return { title: 'No access', detail: null };
  }
  if (meter.state === 'error') {
    return {
      title: meter.error ? `Couldn't read: ${meter.error}` : "Couldn't read",
      detail: null,
    };
  }
  return null;
}

export interface LimitView {
  key: string;
  label: string;
  percent: number;
  reset: string | null;
}

export interface MeterView {
  key: string;
  icon: string;
  title: string;
  account: string | null;
  age: string;
  machines: string;
  machineNames: string;
  stale: boolean;
  hasBars: boolean;
  limits: LimitView[];
  note: MeterNote | null;
}

function clampPercent(left: number): number {
  if (typeof left !== 'number' || !Number.isFinite(left)) return 0;
  return Math.max(0, Math.min(100, Math.round(left)));
}

export interface UsageSectionMachine {
  id: string;
  name: string;
  status: string;
}

export interface UsageSectionMeter {
  meter: UsageMeter;
  shared: string;
}

export interface UsageSection {
  id: string;
  name: string;
  status: string;
  online: boolean;
  notice: boolean;
  meters: UsageSectionMeter[];
  count: number;
  newest: number | null;
}

function isNoticeStatus(status: string): boolean {
  return status === 'offline' || status === 'unauthorised';
}

export function usageSections(
  meters: UsageMeter[],
  machines: UsageSectionMachine[],
  filter: string,
): UsageSection[] {
  const chosen =
    filter !== 'all' && machines.some((machine) => machine.id === filter) ? filter : 'all';
  const sections: UsageSection[] = [];
  for (const machine of machines) {
    if (chosen !== 'all' && machine.id !== chosen) continue;
    if (isNoticeStatus(machine.status)) {
      sections.push({
        id: machine.id,
        name: machine.name,
        status: machine.status,
        online: false,
        notice: true,
        meters: [],
        count: 0,
        newest: null,
      });
      continue;
    }
    const entries: UsageSectionMeter[] = meters
      .filter((meter) => meter.machines.some((on) => on.id === machine.id))
      .map((meter) => ({
        meter,
        shared: meter.machines
          .filter((on) => on.id !== machine.id)
          .map((on) => on.name)
          .join(', '),
      }));
    if (entries.length === 0) continue;
    let newest: number | null = null;
    for (const entry of entries) {
      const at = entry.meter.at;
      if (typeof at !== 'number' || !Number.isFinite(at)) continue;
      if (newest === null || at > newest) newest = at;
    }
    sections.push({
      id: machine.id,
      name: machine.name,
      status: machine.status,
      online: machine.status === 'online',
      notice: false,
      meters: entries,
      count: entries.length,
      newest,
    });
  }
  return sections;
}

export function machineChips(
  meters: UsageMeter[],
  machines: UsageSectionMachine[],
): ChipItem[] {
  return [
    { value: 'all', label: 'All', count: meters.length },
    // A machine that is offline or needs pairing shows a notice, not cards.
    ...machines.map((machine) => ({
      value: machine.id,
      label: machine.name,
      count: isNoticeStatus(machine.status)
        ? undefined
        : meters.filter((meter) => meter.machines.some((on) => on.id === machine.id)).length,
    })),
  ];
}

export function buildMeterView(meter: UsageMeter, now: number): MeterView {
  const hasBars =
    meter.limits.length > 0 && (meter.state === 'ok' || meter.state === 'error');
  const age = ageText(meter.at, now);
  return {
    key: meter.key,
    icon: toolIcon(meter.tool),
    title: meterTitle(meter),
    account: meter.account,
    age: age ? `Read ${age}` : '',
    machines: machinesLabel(meter.machines),
    machineNames: meter.machines.map((machine) => machine.name).join(', '),
    stale: meter.state === 'error',
    hasBars,
    limits: meter.limits.map((limit: UsageLimit, index: number) => ({
      key: `${meter.key}:${index}:${limit.name}`,
      label: limitLabel(limit.name),
      percent: clampPercent(limit.left),
      reset: resetLabel(limit.resets_at, now),
    })),
    note: meterNote(meter),
  };
}

function sameNote(a: MeterNote | null, b: MeterNote | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return a.title === b.title && a.detail === b.detail;
}

export function sameMeterView(a: MeterView, b: MeterView): boolean {
  if (a === b) return true;
  if (
    a.key !== b.key ||
    a.icon !== b.icon ||
    a.title !== b.title ||
    a.account !== b.account ||
    a.age !== b.age ||
    a.machines !== b.machines ||
    a.machineNames !== b.machineNames ||
    a.stale !== b.stale ||
    a.hasBars !== b.hasBars ||
    !sameNote(a.note, b.note) ||
    a.limits.length !== b.limits.length
  ) {
    return false;
  }
  for (let index = 0; index < a.limits.length; index += 1) {
    const left = a.limits[index];
    const right = b.limits[index];
    if (
      left.key !== right.key ||
      left.label !== right.label ||
      left.percent !== right.percent ||
      left.reset !== right.reset
    ) {
      return false;
    }
  }
  return true;
}

export function lastSeenText(seenAt: number | null, now: number): string | null {
  if (typeof seenAt !== 'number' || !Number.isFinite(seenAt)) return null;
  const seconds = Math.max(0, Math.floor((now - seenAt) / 1000));
  if (seconds < 60) return 'last seen just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) {
    return `last seen ${minutes} ${minutes === 1 ? 'minute' : 'minutes'} ago`;
  }
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    return `last seen ${hours} ${hours === 1 ? 'hour' : 'hours'} ago`;
  }
  const days = Math.floor(hours / 24);
  return `last seen ${days} ${days === 1 ? 'day' : 'days'} ago`;
}

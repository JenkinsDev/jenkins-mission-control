import type { NewParams } from '../../app/routes.ts';
import type { ConnectionStatus } from '../../core/connection.ts';
import type {
  AgentStartParams,
  AgentStartResult,
  FolderInfo,
  Space,
  Starter,
  StarterModel,
} from '../../core/protocol.ts';

export type WhereTarget =
  | { kind: 'space'; id: string }
  | { kind: 'folder'; folder: FolderInfo };

export type MachineSummaryInput = {
  status: ConnectionStatus;
  state: { terminals: readonly { parent: string | null }[] } | null;
  seenAt: number | null;
};

export function isSelectable(status: ConnectionStatus | null | undefined): boolean {
  return status === 'online' || status === 'connecting';
}

export function chooseEnvironment(
  environments: readonly { id: string }[],
  statusOf: (id: string) => ConnectionStatus | null,
  preferredId?: string,
): string | null {
  if (preferredId) {
    const found = environments.find((env) => env.id === preferredId);
    return found && isSelectable(statusOf(found.id)) ? found.id : null;
  }
  if (environments.length === 1 && isSelectable(statusOf(environments[0].id))) {
    return environments[0].id;
  }
  return null;
}

export function timeAgo(seenAt: number | null, now: number): string | null {
  if (seenAt === null || !Number.isFinite(seenAt)) return null;
  const diff = Math.max(0, now - seenAt);
  if (diff < 60_000) return 'just now';
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'yesterday';
  return `${days} days ago`;
}

export function machineSummary(input: MachineSummaryInput, now: number): string {
  if (input.status === 'unauthorised') return 'Needs pairing again';
  if (input.status === 'offline') {
    const ago = timeAgo(input.seenAt, now);
    return ago ? `Offline, last seen ${ago}` : 'Offline';
  }
  if (input.status === 'connecting') return 'Connecting…';
  if (!input.state) return 'Loading…';
  const count = input.state.terminals.filter((terminal) => terminal.parent === null).length;
  if (count === 0) return 'No agents';
  return `${count} ${count === 1 ? 'agent' : 'agents'}`;
}

export function normalizePath(path: string): string {
  return (path ?? '').replace(/\\/g, '/').replace(/\/+$/, '');
}

export function folderName(path: string): string {
  const clean = (path ?? '').replace(/\\/g, '/').replace(/\/+$/, '');
  return clean.split('/').pop() || path || '';
}

export function sameFolder(a: string, b: string): boolean {
  return normalizePath(a) === normalizePath(b);
}

export function folderFromPath(path: string): FolderInfo {
  const clean = normalizePath(path) || path;
  return { path: clean, name: folderName(path), git: false };
}

export function prefillTarget(
  spaces: readonly Space[],
  spaceId?: string,
  folderPath?: string,
): WhereTarget | null {
  // Two spaces can share a folder, so a named space comes first.
  if (spaceId && spaces.some((space) => space.id === spaceId)) {
    return { kind: 'space', id: spaceId };
  }
  const folder = folderPath?.trim();
  if (folder) {
    const existing = spaces.find((space) => sameFolder(space.folder, folder));
    if (existing) return { kind: 'space', id: existing.id };
    return { kind: 'folder', folder: folderFromPath(folder) };
  }
  return null;
}

export function starterProgram(starter: Starter): string {
  if (starter.template === null && starter.id.startsWith('agent:')) {
    return starter.id.slice('agent:'.length).toLowerCase();
  }
  const first = starter.command[0] ?? '';
  const clean = first.replace(/\\/g, '/').replace(/\/+$/, '');
  const base = clean.split('/').pop() ?? '';
  return base.toLowerCase().replace(/\.exe$/, '');
}

export function findStarter(starters: readonly Starter[], id: string | null): Starter | null {
  if (!id) return null;
  return starters.find((starter) => starter.id === id) ?? null;
}

export interface ModelChoices {
  program: string;
  list: readonly StarterModel[];
  picked: StarterModel | null;
}

export function modelChoices(
  starter: Starter | null,
  picks: Readonly<Record<string, string>> = {},
): ModelChoices {
  if (!starter) return { program: '', list: [], picked: null };
  const program = starterProgram(starter);
  const list = starter.models ?? [];
  const want = picks[program] ?? starter.pick;
  const picked = list.find((model) => model.family === want) ?? list[0] ?? null;
  return { program, list, picked };
}

export function targetIsValid(target: WhereTarget | null, spaces: readonly Space[]): boolean {
  if (!target) return false;
  if (target.kind === 'folder') return target.folder.path.length > 0;
  return spaces.some((space) => space.id === target.id);
}

export interface StartReadiness {
  status: ConnectionStatus | null;
  stateLoaded: boolean;
  target: WhereTarget | null;
  spaces: readonly Space[];
  starter: Starter | null;
  starting: boolean;
  pendingAgent: boolean;
}

export function canStart(input: StartReadiness): boolean {
  return (
    input.status === 'online' &&
    input.stateLoaded &&
    !input.starting &&
    !input.pendingAgent &&
    targetIsValid(input.target, input.spaces) &&
    input.starter !== null
  );
}

export function buildStartParams(
  target: WhereTarget,
  starter: Starter,
  message: string,
  pickedModel: StarterModel | null = null,
): AgentStartParams {
  const params: AgentStartParams = {
    command: starter.template !== null ? starter.template : starter.command,
  };
  if (target.kind === 'space') params.space = target.id;
  else params.folder = target.folder.path;
  if (pickedModel && starter.template === null) params.model = pickedModel.model;
  const trimmed = message.trim();
  if (trimmed) params.message = trimmed;
  return params;
}

export type StartOutcome =
  | { kind: 'open'; terminal: string }
  | { kind: 'unsent'; terminal: string; reason: string | null };

export function startOutcome(result: AgentStartResult): StartOutcome {
  if (result.message && result.message.sent === false) {
    return { kind: 'unsent', terminal: result.terminal, reason: result.message.reason ?? null };
  }
  return { kind: 'open', terminal: result.terminal };
}

export function errorMessage(err: unknown): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === 'string' && err) return err;
  if (err && typeof err === 'object') {
    const message = (err as { message?: unknown }).message;
    if (typeof message === 'string' && message) return message;
  }
  return 'Unknown error';
}

/** The request may have reached the machine, so starting again could make a second agent. */
export function mayHaveStarted(err: unknown): boolean {
  const message = errorMessage(err);
  if (/timed?\s*out|timeout/i.test(message)) return true;
  if ((err as { code?: unknown } | null)?.code !== 'unavailable') return false;
  return !/^not connected/i.test(message);
}

export function unsentMessage(reason: string | null): string {
  const clean = reason?.trim();
  const why = clean ? clean : 'the agent did not take it';
  return `The agent started, but the message was not sent: ${why}. It is still in First message.`;
}

export function paramsKey(params: NewParams | undefined): string {
  if (!params) return '';
  return JSON.stringify([
    params.environment ?? null,
    params.space ?? null,
    params.folder ?? null,
    params.message ?? null,
  ]);
}

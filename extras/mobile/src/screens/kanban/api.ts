import { RpcError } from '../../core/client.ts';
import type { KanbanResponse } from '../../core/protocol.ts';
import type {
  Board,
  Card,
  CardPatch,
  Column,
  ColumnPatch,
  Feature,
  FeaturePatch,
  ItemInput,
  ItemPatch,
  Link,
  Note,
  Priority,
  Project,
  ProjectPatch,
  ProjectsResponse,
} from './types.ts';

export type KanbanRequest = (
  method: string,
  path: string,
  body?: unknown,
) => Promise<KanbanResponse>;

export class KanbanApiError extends Error {
  code: string;
  status: number;

  constructor(code: string, message: string, status: number) {
    super(message);
    this.name = 'KanbanApiError';
    this.code = code;
    this.status = status;
  }
}

export function errorFrom(error: unknown): KanbanApiError {
  if (error instanceof KanbanApiError) return error;
  if (error instanceof RpcError) {
    return new KanbanApiError(error.code === 'unavailable' ? 'offline' : error.code, error.message, 0);
  }
  return new KanbanApiError(
    'internal',
    error instanceof Error ? error.message : 'The kanban request failed.',
    0,
  );
}

function errorBody(body: unknown, status: number): { code: string; message: string } {
  if (body && typeof body === 'object' && 'error' in body) {
    const inner = (body as { error?: unknown }).error;
    if (inner && typeof inner === 'object') {
      const code = (inner as { code?: unknown }).code;
      const message = (inner as { message?: unknown }).message;
      if (typeof code === 'string' && typeof message === 'string') {
        return { code, message };
      }
    }
  }
  return { code: 'internal', message: `Request failed (${status}).` };
}

export function createKanbanApi(request: KanbanRequest) {
  async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
    let response: KanbanResponse;
    try {
      response = await request(method, path, body);
    } catch (error) {
      throw errorFrom(error);
    }
    if (!response || typeof response.status !== 'number') {
      throw new KanbanApiError('internal', 'The kanban answer was not readable.', 0);
    }
    if (response.status < 200 || response.status >= 300) {
      const parsed = errorBody(response.body, response.status);
      throw new KanbanApiError(parsed.code, parsed.message, response.status);
    }
    return (response.status === 204 ? null : response.body) as T;
  }

  const enc = encodeURIComponent;

  return {
    listProjects: () => call<ProjectsResponse>('GET', '/projects?archived=1'),
    createProject: (name: string) => call<Board>('POST', '/projects', { name }),
    getBoard: (id: string) => call<Board>('GET', `/projects/${enc(id)}?archived=1`),
    updateProject: (id: string, patch: ProjectPatch) =>
      call<Project>('PATCH', `/projects/${enc(id)}`, patch),
    deleteProject: (id: string) => call<null>('DELETE', `/projects/${enc(id)}`),
    createColumn: (projectId: string, name: string) =>
      call<Column>('POST', `/projects/${enc(projectId)}/columns`, { name }),
    updateColumn: (id: number, patch: ColumnPatch) =>
      call<Column>('PATCH', `/columns/${enc(String(id))}`, patch),
    deleteColumn: (id: number, moveTo?: number) =>
      call<null>(
        'DELETE',
        `/columns/${enc(String(id))}${moveTo === undefined ? '' : `?move_to=${enc(String(moveTo))}`}`,
      ),
    createCard: (columnId: number, title: string) =>
      call<Card>('POST', `/columns/${enc(String(columnId))}/cards`, { title }),
    getCard: (id: string) => call<Card>('GET', `/cards/${enc(id)}`),
    updateCard: (id: string, patch: CardPatch) =>
      call<Card>('PATCH', `/cards/${enc(id)}`, patch),
    moveCard: (id: string, columnId: number, position?: number) =>
      call<Card>('POST', `/cards/${enc(id)}/move`, {
        column_id: columnId,
        ...(position === undefined ? {} : { position }),
      }),
    addLink: (kind: 'needs' | 'with', from: string, to: string) =>
      call<Link>('POST', '/links', { kind, from, to }),
    deleteLink: (id: number) => call<null>('DELETE', `/links/${enc(String(id))}`),
    addNote: (cardId: string, author: string, body: string) =>
      call<Note>('POST', `/cards/${enc(cardId)}/notes`, { author, body }),
    updateNote: (id: number, body: string) =>
      call<Note>('PATCH', `/notes/${enc(String(id))}`, { body }),
    deleteNote: (id: number) => call<null>('DELETE', `/notes/${enc(String(id))}`),
    addItems: (cardId: string, items: ItemInput[]) =>
      call<Card>('POST', `/cards/${enc(cardId)}/items`, { items }),
    updateItem: (id: number, patch: ItemPatch) =>
      call<Card>('PATCH', `/items/${enc(String(id))}`, patch),
    deleteItem: (id: number) => call<null>('DELETE', `/items/${enc(String(id))}`),
    setPriority: (cardId: string, priority: Priority | null) =>
      call<Card>('PATCH', `/cards/${enc(cardId)}`, { priority }),
    archiveCard: (cardId: string) =>
      call<Card>('PATCH', `/cards/${enc(cardId)}`, { archived: true }),
    restoreCard: (cardId: string) =>
      call<Card>('PATCH', `/cards/${enc(cardId)}`, { archived: false }),
    deleteCard: (cardId: string) => call<null>('DELETE', `/cards/${enc(cardId)}`),
    createFeature: (projectId: string, slug: string, title: string) =>
      call<Feature>('POST', `/projects/${enc(projectId)}/features`, { slug, title }),
    updateFeature: (id: number, patch: FeaturePatch) =>
      call<Feature>('PATCH', `/features/${enc(String(id))}`, patch),
    setCardFeatures: (cardId: string, features: string[]) =>
      call<Card>('PATCH', `/cards/${enc(cardId)}`, { features }),
  };
}

export type KanbanApi = ReturnType<typeof createKanbanApi>;

export function failure(what: string, error: unknown): string {
  const message = errorFrom(error).message.trim();
  const prefix = `${what} failed.`;
  return message ? `${prefix} ${message}` : prefix;
}

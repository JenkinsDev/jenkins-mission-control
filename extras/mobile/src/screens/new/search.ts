import { systemClock } from '../../core/clock.ts';
import type { Clock } from '../../core/clock.ts';
import type { FolderInfo, FoldersSearchResult } from '../../core/protocol.ts';
import { errorMessage } from './rules.ts';

export type FolderSearchStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface FolderSearchSnapshot {
  query: string;
  status: FolderSearchStatus;
  folders: FolderInfo[];
  error: string | null;
}

export interface FolderSearchOptions {
  search: (query: string) => Promise<FoldersSearchResult>;
  clock?: Clock;
  delayMs?: number;
}

export interface FolderSearchController {
  getSnapshot(): FolderSearchSnapshot;
  subscribe(listener: () => void): () => void;
  setQuery(text: string): void;
  retry(): void;
  cancel(): void;
}

function cleanFolders(result: FoldersSearchResult | null | undefined): FolderInfo[] {
  const list = Array.isArray(result?.folders) ? result.folders : [];
  const folders: FolderInfo[] = [];
  for (const entry of list) {
    if (!entry || typeof entry !== 'object') continue;
    if (typeof entry.path !== 'string' || typeof entry.name !== 'string') continue;
    folders.push({ path: entry.path, name: entry.name, git: Boolean(entry.git) });
  }
  return folders;
}

export function createFolderSearch(options: FolderSearchOptions): FolderSearchController {
  const clock = options.clock ?? systemClock;
  const delayMs = options.delayMs ?? 250;
  const listeners = new Set<() => void>();
  let snapshot: FolderSearchSnapshot = { query: '', status: 'idle', folders: [], error: null };
  let sequence = 0;
  let timer: unknown = null;
  let disposed = false;

  function publish(next: FolderSearchSnapshot): void {
    snapshot = next;
    for (const listener of [...listeners]) listener();
  }

  function clearTimer(): void {
    if (timer !== null) {
      clock.clearTimeout(timer);
      timer = null;
    }
  }

  function run(query: string, seq: number): void {
    let task: Promise<FoldersSearchResult>;
    try {
      task = Promise.resolve(options.search(query));
    } catch (err) {
      task = Promise.reject(err);
    }
    task.then(
      (result) => {
        if (disposed || seq !== sequence) return;
        publish({ query, status: 'ready', folders: cleanFolders(result), error: null });
      },
      (err) => {
        if (disposed || seq !== sequence) return;
        publish({ query, status: 'error', folders: [], error: errorMessage(err) });
      },
    );
  }

  function searchNow(query: string): void {
    const seq = ++sequence;
    publish({ query, status: 'loading', folders: [], error: null });
    run(query, seq);
  }

  function setQuery(text: string): void {
    if (disposed) return;
    const query = String(text ?? '').trim();
    if (query === snapshot.query) return;
    clearTimer();
    sequence++;
    if (!query) {
      publish({ query: '', status: 'idle', folders: [], error: null });
      return;
    }
    const seq = sequence;
    publish({ query, status: 'loading', folders: [], error: null });
    timer = clock.setTimeout(() => {
      timer = null;
      if (disposed || seq !== sequence) return;
      run(query, seq);
    }, delayMs);
  }

  function retry(): void {
    if (disposed) return;
    const query = snapshot.query.trim();
    if (!query) return;
    clearTimer();
    searchNow(query);
  }

  function cancel(): void {
    if (disposed) return;
    clearTimer();
    sequence++;
    const changed =
      snapshot.status !== 'idle' ||
      snapshot.query !== '' ||
      snapshot.folders.length > 0 ||
      snapshot.error !== null;
    if (changed) publish({ query: '', status: 'idle', folders: [], error: null });
  }

  return {
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setQuery,
    retry,
    cancel,
  };
}

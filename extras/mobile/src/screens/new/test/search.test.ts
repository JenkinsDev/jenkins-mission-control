import test from 'node:test';
import assert from 'node:assert/strict';

import type { Clock } from '../../../core/clock.ts';
import type { FoldersSearchResult } from '../../../core/protocol.ts';
import { createFolderSearch } from '../search.ts';

function fakeClock() {
  let now = 0;
  let nextId = 1;
  const timers = new Map<number, { at: number; fn: () => void }>();
  const clock: Clock & { advance(ms: number): void } = {
    now: () => now,
    setTimeout: (fn, ms) => {
      const id = nextId++;
      timers.set(id, { at: now + ms, fn });
      return id;
    },
    clearTimeout: (handle) => {
      timers.delete(handle as number);
    },
    advance: (ms) => {
      now += ms;
      for (;;) {
        const due = [...timers.entries()]
          .filter(([, entry]) => entry.at <= now)
          .sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0];
        if (!due) break;
        timers.delete(due[0]);
        due[1].fn();
      }
    },
  };
  return clock;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (err: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function flush(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}

test('folder search waits for the debounce and only sends the latest query', async () => {
  const clock = fakeClock();
  const sent: string[] = [];
  const search = createFolderSearch({
    clock,
    search: (query) => {
      sent.push(query);
      return Promise.resolve({ folders: [{ path: `/home/me/${query}`, name: query, git: false }] });
    },
  });
  const seen: string[] = [];
  search.subscribe(() => seen.push(`${search.getSnapshot().status}:${search.getSnapshot().query}`));

  search.setQuery('v');
  clock.advance(100);
  search.setQuery('ve');
  clock.advance(100);
  search.setQuery('vega');
  clock.advance(249);
  assert.deepEqual(sent, []);
  assert.equal(search.getSnapshot().status, 'loading');

  clock.advance(1);
  assert.deepEqual(sent, ['vega']);
  assert.equal(search.getSnapshot().status, 'loading');
  await flush();
  assert.equal(search.getSnapshot().status, 'ready');
  assert.deepEqual(search.getSnapshot().folders, [
    { path: '/home/me/vega', name: 'vega', git: false },
  ]);
  assert.equal(seen.at(-1), 'ready:vega');
});

test('late folder answers are ignored after a newer query or cancel', async () => {
  const clock = fakeClock();
  const requests = new Map<string, ReturnType<typeof deferred<FoldersSearchResult>>>();
  const search = createFolderSearch({
    clock,
    search: (query) => {
      const pending = deferred<FoldersSearchResult>();
      requests.set(query, pending);
      return pending.promise;
    },
  });

  search.setQuery('alpha');
  clock.advance(250);
  search.setQuery('beta');
  clock.advance(250);
  assert.deepEqual([...requests.keys()], ['alpha', 'beta']);

  requests.get('beta')?.resolve({ folders: [{ path: '/b', name: 'beta', git: true }] });
  await flush();
  assert.equal(search.getSnapshot().status, 'ready');
  assert.equal(search.getSnapshot().query, 'beta');

  requests.get('alpha')?.resolve({ folders: [{ path: '/a', name: 'alpha', git: false }] });
  await flush();
  assert.equal(search.getSnapshot().query, 'beta');
  assert.deepEqual(search.getSnapshot().folders, [{ path: '/b', name: 'beta', git: true }]);

  search.setQuery('gamma');
  clock.advance(250);
  search.cancel();
  requests.get('gamma')?.resolve({ folders: [{ path: '/g', name: 'gamma', git: false }] });
  await flush();
  assert.equal(search.getSnapshot().status, 'idle');
  assert.deepEqual(search.getSnapshot().folders, []);
});

test('folder search keeps the query on error and retry runs at once', async () => {
  const clock = fakeClock();
  let fail = true;
  const sent: string[] = [];
  const search = createFolderSearch({
    clock,
    search: (query) => {
      sent.push(query);
      if (fail) return Promise.reject(new Error('The machine is offline'));
      return Promise.resolve({ folders: [{ path: '/p', name: 'proj', git: false }] });
    },
  });

  search.setQuery('proj');
  clock.advance(250);
  await flush();
  assert.equal(search.getSnapshot().status, 'error');
  assert.equal(search.getSnapshot().error, 'The machine is offline');
  assert.equal(search.getSnapshot().query, 'proj');

  fail = false;
  search.retry();
  assert.equal(search.getSnapshot().status, 'loading');
  assert.deepEqual(sent, ['proj', 'proj']);
  await flush();
  assert.equal(search.getSnapshot().status, 'ready');
  assert.equal(search.getSnapshot().folders.length, 1);

  search.setQuery('   ');
  assert.equal(search.getSnapshot().status, 'idle');
  assert.equal(search.getSnapshot().query, '');
});

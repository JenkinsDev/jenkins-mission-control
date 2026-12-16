import test from 'node:test';
import assert from 'node:assert/strict';

import type { AgentStartParams, AgentStartResult } from '../../../core/protocol.ts';
import { createStartRunner } from '../start.ts';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (err: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

test('start runner ignores a second tap while the first request is in flight', async () => {
  const params: AgentStartParams = { space: 's1', command: ['claude'], message: 'hi' };
  const calls: AgentStartParams[] = [];
  const pending = deferred<AgentStartResult>();
  const runner = createStartRunner((input) => {
    calls.push(input);
    return pending.promise;
  });

  const first = runner.start(params);
  const second = runner.start(params);
  assert.equal(runner.busy, true);
  assert.equal(calls.length, 1);
  assert.equal(await second, null);

  pending.resolve({ terminal: 't1', message: { sent: true, reason: null } });
  assert.deepEqual(await first, { kind: 'opened', terminal: 't1' });
  assert.equal(runner.busy, false);
  assert.equal(calls.length, 1);
});

test('start runner reports unsent messages and keeps the terminal', async () => {
  const runner = createStartRunner(async () => ({
    terminal: 't2',
    message: { sent: false, reason: 'not ready' },
  }));
  assert.deepEqual(await runner.start({ folder: '/tmp', command: 'opus', message: 'hi' }), {
    kind: 'unsent',
    terminal: 't2',
    reason: 'not ready',
  });
});

test('start runner classifies timeouts, never retries on its own, and allows a manual retry', async () => {
  let calls = 0;
  let mode: 'timeout' | 'fail' | 'ok' = 'timeout';
  const runner = createStartRunner(async () => {
    calls += 1;
    if (mode === 'timeout') throw new Error('Request timed out: agent.start');
    if (mode === 'fail') throw new Error('Pick a space first.');
    return { terminal: 't3', message: null };
  });

  const params: AgentStartParams = { folder: '/tmp', command: ['claude'] };
  assert.deepEqual(await runner.start(params), { kind: 'timeout' });
  assert.equal(calls, 1);
  await Promise.resolve();
  assert.equal(calls, 1);
  assert.equal(runner.busy, false);

  mode = 'fail';
  assert.deepEqual(await runner.start(params), {
    kind: 'failed',
    message: 'Pick a space first.',
  });
  assert.equal(calls, 2);

  mode = 'ok';
  assert.deepEqual(await runner.start(params), { kind: 'opened', terminal: 't3' });
  assert.equal(calls, 3);
});

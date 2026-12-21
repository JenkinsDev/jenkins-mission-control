import test from 'node:test';
import assert from 'node:assert/strict';

import { createAlertsLedger, type Alert, type PostAction } from '../../core/alerts.ts';
import { alertsUrl, createAlertSync, parseAlertsAnswer, type AlertsFetch } from '../alert-sync.ts';

function memory() {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  };
}

function alert(id: string, patch: Partial<Alert> = {}): Alert {
  return { id, kind: 'needs_you', terminal: `t-${id}`, callout: null, name: `agent ${id}`, title: null, since: 1, ...patch };
}

interface Reply {
  status: number;
  body?: unknown;
  hang?: boolean;
  throws?: boolean;
}

function setup(machines: Record<string, { url: string; token: string | null }> = { mac: { url: 'https://mac.ts.net:4318/', token: 'tok' } }) {
  const replies: Reply[] = [];
  const calls: { url: string; headers: Record<string, string> }[] = [];
  const posted: PostAction[] = [];
  const cleared: string[] = [];
  let open: { environment: string; terminal: string } | null = null;
  const fetch: AlertsFetch = (url, init) => {
    calls.push({ url, headers: init.headers });
    const reply = replies.shift() ?? { status: 500 };
    if (reply.throws) return Promise.reject(new Error('network'));
    if (reply.hang) {
      return new Promise((_, reject) => {
        init.signal.addEventListener('abort', () => reject(new Error('aborted')));
      });
    }
    return Promise.resolve({
      ok: reply.status >= 200 && reply.status < 300,
      status: reply.status,
      json: async () => reply.body,
    });
  };
  const sync = createAlertSync({
    ledger: createAlertsLedger(memory()),
    fetch,
    notifier: {
      post: async (action) => void posted.push(action),
      clear: async (tag) => void cleared.push(tag),
    },
    machine: (id) => machines[id] ?? null,
    openAgent: () => open,
    timeoutMs: 20,
  });
  const answer = (...alerts: Alert[]) => ({ status: 200, body: { environment: { id: 'mac', name: 'Mac' }, alerts } });
  return {
    sync,
    replies,
    calls,
    posted,
    cleared,
    answer,
    setOpen: (value: typeof open) => {
      open = value;
    },
  };
}

test('asks the machine with its token and no trailing slash', async () => {
  const t = setup();
  t.replies.push(t.answer());
  assert.equal(await t.sync.check('mac'), 'checked');
  assert.deepEqual(t.calls, [{ url: 'https://mac.ts.net:4318/alerts', headers: { Authorization: 'Bearer tok' } }]);
  assert.equal(alertsUrl('https://a:1//'), 'https://a:1/alerts');
});

test('the first check records what is open, later checks post new alerts and clear gone ones', async () => {
  const t = setup();
  t.replies.push(t.answer(alert('a')));
  await t.sync.check('mac');
  assert.equal(t.posted.length, 0);

  t.replies.push(t.answer(alert('a'), alert('b', { kind: 'finished' })));
  await t.sync.check('mac');
  assert.deepEqual(t.posted.map((p) => [p.alert.id, p.sound, p.machineName]), [['b', false, 'Mac']]);

  t.replies.push(t.answer(alert('b', { kind: 'finished' })));
  await t.sync.check('mac');
  assert.deepEqual(t.cleared, ['mac|a']);
  assert.equal(t.posted.length, 1);
});

test('the agent open on that machine posts nothing; the same terminal on another machine does', async () => {
  const t = setup();
  t.replies.push(t.answer());
  await t.sync.check('mac');
  t.setOpen({ environment: 'mac', terminal: 't-a' });
  t.replies.push(t.answer(alert('a'), alert('b')));
  await t.sync.check('mac');
  assert.deepEqual(t.posted.map((p) => p.alert.id), ['b']);

  t.setOpen({ environment: 'linux', terminal: 't-c' });
  t.replies.push(t.answer(alert('a'), alert('b'), alert('c')));
  await t.sync.check('mac');
  assert.deepEqual(t.posted.map((p) => p.alert.id), ['b', 'c']);
});

test('401 forgets the machine and clears its notifications', async () => {
  const t = setup();
  t.replies.push(t.answer());
  await t.sync.check('mac');
  t.replies.push(t.answer(alert('a')));
  await t.sync.check('mac');
  t.replies.push({ status: 401 });
  assert.equal(await t.sync.check('mac'), 'forgotten');
  assert.deepEqual(t.cleared, ['mac|a']);

  // The next check after pairing again records without posting.
  t.replies.push(t.answer(alert('a'), alert('z')));
  await t.sync.check('mac');
  assert.equal(t.posted.length, 1);
});

test('network errors, timeouts, other statuses and bad answers change nothing', async () => {
  const t = setup();
  t.replies.push(t.answer(alert('a')));
  await t.sync.check('mac');
  t.replies.push({ status: 0, throws: true }, { status: 0, hang: true }, { status: 404 }, { status: 200, body: { alerts: 'no' } });
  assert.equal(await t.sync.check('mac'), 'failed');
  assert.equal(await t.sync.check('mac'), 'failed');
  assert.equal(await t.sync.check('mac'), 'failed');
  assert.equal(await t.sync.check('mac'), 'failed');
  assert.deepEqual(t.cleared, []);
  assert.deepEqual(t.posted, []);
});

test('an unpaired machine is not asked', async () => {
  const t = setup({});
  assert.equal(await t.sync.check('mac'), 'unknown');
  assert.equal(t.calls.length, 0);
});

test('checks of one machine run one after another, so an alert posts once', async () => {
  const t = setup();
  t.replies.push(t.answer());
  await t.sync.check('mac');
  t.replies.push(t.answer(alert('a')), t.answer(alert('a')));
  await Promise.all([t.sync.check('mac'), t.sync.check('mac')]);
  assert.deepEqual(t.posted.map((p) => p.alert.id), ['a']);
});

test('forget clears what the machine had shown', async () => {
  const t = setup();
  t.replies.push(t.answer(alert('a')));
  await t.sync.check('mac');
  await t.sync.forget('mac');
  assert.deepEqual(t.cleared, ['mac|a']);
});

test('parseAlertsAnswer drops malformed and unknown alerts', () => {
  assert.equal(parseAlertsAnswer(null), null);
  assert.equal(parseAlertsAnswer({ alerts: [] }), null);
  const parsed = parseAlertsAnswer({
    environment: { id: 'mac', name: 'Mac' },
    alerts: [alert('a'), { ...alert('b'), kind: 'party' }, { id: 3 }, alert('c', { kind: 'decision', terminal: null, callout: 7, title: 'Ship?' })],
  });
  assert.deepEqual(parsed?.alerts.map((a) => a.id), ['a', 'c']);
});

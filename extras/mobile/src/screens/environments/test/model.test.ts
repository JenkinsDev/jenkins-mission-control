import test from 'node:test';
import assert from 'node:assert/strict';
import type { Callout } from '../../../core/callouts.ts';
import type { EnvironmentInfo, State, Terminal } from '../../../core/protocol.ts';
import type { UsageMeter } from '../../../core/usage.ts';
import {
  buildEnvironmentSpaces,
  buildMachineUsage,
  calloutsSummary,
  countAgents,
  machineSummary,
  orderedCallouts,
  spacesSummary,
} from '../model.ts';

const ENV: EnvironmentInfo = { id: 'mbp', name: 'Davids-MacBook-Pro', platform: 'darwin', version: '1' };

function terminal(overrides: Partial<Terminal> & { address: string }): Terminal {
  return {
    parent: null,
    space: 'vo',
    tab: 't1',
    name: null,
    title: '',
    cwd: '/x',
    startedAt: null,
    program: 'claude-code',
    template: null,
    status: 'working',
    since: null,
    cols: null,
    rows: null,
    chat: null,
    ...overrides,
  };
}

function stateWith(terminals: Terminal[]): State {
  return {
    at: 1,
    environment: ENV,
    spaces: [
      {
        id: 'vo',
        name: 'Vega Omega',
        folder: '/x/vo',
        color: '#22a99a',
        tabs: [{ id: 't1', name: '1', terminals: terminals.map((item) => item.address) }],
      },
    ],
    terminals,
    starters: [],
    kanban: { available: true },
  };
}

function callout(overrides: Partial<Callout> = {}): Callout {
  return {
    id: 1,
    kind: 'decision',
    agent: 'a1',
    card: null,
    title: 'Question',
    body: 'Body',
    created_at: 1,
    read_at: null,
    closed_at: null,
    answer: null,
    options: null,
    ...overrides,
  };
}

test('spaces flatten tabs, sort by display status and read the doing message', () => {
  const state = stateWith([
    terminal({ address: 'a1', title: 'Running one', status: 'working', message: 'Working now' }),
    terminal({ address: 'a2', title: 'Needs from block', status: 'blocked' }),
    terminal({ address: 'a3', title: 'Idle one', status: 'idle' }),
    terminal({ address: 'a4', title: 'Stalled one', status: 'error' }),
    terminal({ address: 'a5', title: 'Read one', status: 'done' }),
    terminal({ address: 'a6', title: 'Needs from callout', status: 'working' }),
    terminal({ address: 'a7', title: 'Running two', status: 'working' }),
  ]);
  const callouts = [callout({ id: 2, agent: 'a6' })];
  const spaces = buildEnvironmentSpaces(state, callouts);
  assert.equal(spaces.length, 1);
  assert.equal(spaces[0].name, 'Vega Omega');
  assert.deepEqual(
    spaces[0].agents.map((agent) => [agent.address, agent.status]),
    [
      ['a2', 'needs'],
      ['a6', 'needs'],
      ['a4', 'stalled'],
      ['a5', 'read'],
      ['a1', 'running'],
      ['a7', 'running'],
      ['a3', 'idle'],
    ],
  );
  assert.equal(spaces[0].agents.find((agent) => agent.address === 'a1')?.message, 'Working now');
  assert.equal(spaces[0].agents.find((agent) => agent.address === 'a2')?.message, '');
  assert.equal(countAgents(spaces), 7);
});

test('an open decision lifts an agent to needs, a closed one does not', () => {
  const state = stateWith([
    terminal({ address: 'a1', title: 'Errored', status: 'error' }),
    terminal({ address: 'a2', title: 'Working', status: 'working' }),
  ]);
  const open = buildEnvironmentSpaces(state, [callout({ agent: 'a1' })]);
  assert.equal(open[0].agents.find((agent) => agent.address === 'a1')?.status, 'needs');

  const closed = buildEnvironmentSpaces(state, [
    callout({ agent: 'a1', closed_at: 2, answer: 'Yes' }),
  ]);
  assert.equal(closed[0].agents.find((agent) => agent.address === 'a1')?.status, 'stalled');
  assert.equal(closed[0].agents.find((agent) => agent.address === 'a2')?.status, 'running');
  assert.deepEqual(buildEnvironmentSpaces(null, []), []);
});

test('machine and spaces summaries use the mock wording online and offline', () => {
  assert.equal(machineSummary(true, 3, 7), 'Online · 7 agents in 3 spaces');
  assert.equal(machineSummary(false, 3, 7), '3 spaces');
  assert.equal(spacesSummary(true, 3, 7), '3 spaces, 7 agents');
  assert.equal(spacesSummary(false, 3, 7), '3 spaces');
});

function meter(overrides: Partial<UsageMeter> = {}): UsageMeter {
  return {
    key: 'claude\u0000account:me@example.com',
    tool: 'claude',
    account: 'me@example.com',
    plan: 'team',
    machines: [{ id: 'mbp', name: 'Davids-MacBook-Pro' }],
    at: 970_000,
    state: 'ok',
    error: null,
    limits: [
      { name: '5-hour', left: 69.4, resets_at: null },
      { name: 'weekly', left: 61, resets_at: null },
    ],
    ...overrides,
  };
}

test('usage picks the lowest limit for the row and builds accounts and bars', () => {
  const now = 1_000_000;
  const meters = [
    meter(),
    meter({
      key: 'codex\u0000account:me@example.com',
      tool: 'codex',
      plan: 'team',
      at: 880_000,
      limits: [{ name: '5-hour', left: 8, resets_at: now - 1000 }],
    }),
    meter({
      key: 'claude\u0000account:desk@example.com',
      machines: [{ id: 'desk', name: 'david-desktop' }],
      limits: [{ name: '5-hour', left: 1, resets_at: null }],
    }),
  ];
  const usage = buildMachineUsage(meters, 'mbp', now);
  assert.ok(usage);
  assert.equal(usage.summary, 'Codex Team has 8% left this session');
  assert.deepEqual(
    usage.accounts.map((account) => [account.program, account.title, account.read]),
    [
      ['claude', 'Claude Team', 'Read now'],
      ['codex', 'Codex Team', 'Read 2m ago'],
    ],
  );
  assert.deepEqual(
    usage.accounts[0].limits.map((limit) => [limit.label, limit.percent, limit.reset]),
    [
      ['This session', 69, null],
      ['This week', 61, null],
    ],
  );
  assert.deepEqual(
    usage.accounts[1].limits.map((limit) => [limit.label, limit.percent, limit.reset]),
    [['This session', 8, 'now']],
  );
});

test('usage names Fable in the summary and skips machines without limits', () => {
  const now = 1_000_000;
  const fable = meter({
    limits: [
      { name: 'Fable', left: 88, resets_at: null },
      { name: 'weekly', left: 90, resets_at: null },
    ],
  });
  const usage = buildMachineUsage([fable], 'mbp', now);
  assert.ok(usage);
  assert.equal(usage.summary, 'Claude Team has 88% left for Fable');
  assert.equal(buildMachineUsage([fable], 'desk', now), null);
  assert.equal(
    buildMachineUsage([meter({ limits: [] })], 'mbp', now),
    null,
  );
});

test('callouts summary counts open decisions and unread notes with plurals', () => {
  assert.equal(calloutsSummary([]), 'Nothing waiting on you');
  assert.equal(calloutsSummary([callout()]), '1 open decision');
  assert.equal(
    calloutsSummary([
      callout({ id: 1 }),
      callout({ id: 2 }),
      callout({ id: 3, kind: 'note' }),
      callout({ id: 4, kind: 'note' }),
    ]),
    '2 open decisions, 2 unread notes',
  );
  assert.equal(
    calloutsSummary([
      callout({ closed_at: 5, answer: 'Yes' }),
      callout({ kind: 'note', read_at: 6 }),
    ]),
    'Nothing waiting on you',
  );
  assert.equal(
    calloutsSummary([callout({ kind: 'note' })]),
    '1 unread note',
  );
});

test('pending callouts come first and keep their newest-first order', () => {
  const list = [
    callout({ id: 5, closed_at: 1, answer: 'a' }),
    callout({ id: 4, kind: 'note' }),
    callout({ id: 3 }),
    callout({ id: 2, kind: 'note', read_at: 1 }),
    callout({ id: 1, closed_at: 2, answer: 'b' }),
  ];
  assert.deepEqual(
    orderedCallouts(list).map((item) => item.id),
    [4, 3, 5, 2, 1],
  );
});

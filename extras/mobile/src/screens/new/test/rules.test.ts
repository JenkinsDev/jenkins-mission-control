import test from 'node:test';
import assert from 'node:assert/strict';

import type { ConnectionStatus } from '../../../core/connection.ts';
import {
  buildStartParams,
  canStart,
  chooseEnvironment,
  errorMessage,
  folderFromPath,
  isSelectable,
  mayHaveStarted,
  machineSummary,
  modelChoices,
  paramsKey,
  prefillTarget,
  starterProgram,
  startOutcome,
  targetIsValid,
  timeAgo,
  unsentMessage,
} from '../rules.ts';
import type { Space, Starter } from '../../../core/protocol.ts';

const SPACES: Space[] = [
  { id: 's1', name: 'Vega Omega', folder: '/Users/me/Code/vega', color: 'ansi4', tabs: [] },
  { id: 's2', name: 'mission-control', folder: '/Users/me/Code/mission-control', tabs: [] },
];

const CLAUDE: Starter = {
  id: 'agent:claude',
  name: 'Claude Code',
  template: null,
  command: ['claude'],
};

const OPUS: Starter = {
  id: 'tpl:opus:0',
  name: 'opus',
  template: 'opus',
  command: ['/usr/local/bin/claude', '--model', 'opus'],
};

test('only online and connecting machines can be chosen', () => {
  const statuses: (ConnectionStatus | null)[] = [
    'online',
    'connecting',
    'offline',
    'unauthorised',
    null,
  ];
  assert.deepEqual(statuses.map(isSelectable), [true, true, false, false, false]);
});

test('chooseEnvironment prefers the requested machine and auto-selects a single one', () => {
  const machines = [{ id: 'mac' }, { id: 'desk' }];
  const statusOf = (id: string): ConnectionStatus | null =>
    id === 'mac' ? 'online' : id === 'desk' ? 'offline' : null;

  assert.equal(chooseEnvironment(machines, statusOf, 'mac'), 'mac');
  assert.equal(chooseEnvironment(machines, statusOf, 'desk'), null);
  assert.equal(chooseEnvironment(machines, statusOf, 'missing'), null);
  assert.equal(chooseEnvironment(machines, statusOf), null);

  assert.equal(chooseEnvironment([{ id: 'mac' }], statusOf), 'mac');
  assert.equal(chooseEnvironment([{ id: 'desk' }], statusOf), null);
  assert.equal(
    chooseEnvironment([{ id: 'mac' }], () => 'connecting'),
    'mac',
  );
});

test('timeAgo and machineSummary describe machine rows', () => {
  const now = 10_000_000;
  assert.equal(timeAgo(null, now), null);
  assert.equal(timeAgo(now - 20_000, now), 'just now');
  assert.equal(timeAgo(now - 60_000, now), '1 minute ago');
  assert.equal(timeAgo(now - 48 * 60_000, now), '48 minutes ago');
  assert.equal(timeAgo(now - 3 * 3_600_000, now), '3 hours ago');
  assert.equal(timeAgo(now - 30 * 3_600_000, now), 'yesterday');
  assert.equal(timeAgo(now - 3 * 86_400_000, now), '3 days ago');

  const state = {
    terminals: [
      { parent: null },
      { parent: 't1' },
      { parent: null },
    ],
  };
  assert.equal(machineSummary({ status: 'online', state, seenAt: now }, now), '2 agents');
  assert.equal(
    machineSummary({ status: 'online', state: { terminals: [{ parent: null }] }, seenAt: now }, now),
    '1 agent',
  );
  assert.equal(
    machineSummary({ status: 'online', state: { terminals: [] }, seenAt: now }, now),
    'No agents',
  );
  assert.equal(machineSummary({ status: 'online', state: null, seenAt: now }, now), 'Loading…');
  assert.equal(machineSummary({ status: 'connecting', state, seenAt: null }, now), 'Connecting…');
  assert.equal(
    machineSummary({ status: 'offline', state, seenAt: now - 48 * 60_000 }, now),
    'Offline, last seen 48 minutes ago',
  );
  assert.equal(machineSummary({ status: 'offline', state, seenAt: null }, now), 'Offline');
  assert.equal(
    machineSummary({ status: 'unauthorised', state, seenAt: null }, now),
    'Needs pairing again',
  );
});

test('folders normalise paths and prefill spaces or new folders', () => {
  assert.equal(folderFromPath('/Users/me/Code/vega/').path, '/Users/me/Code/vega');
  assert.equal(folderFromPath('/Users/me/Code/vega/').name, 'vega');
  assert.equal(folderFromPath('C:\\Users\\me\\Proj\\').name, 'Proj');

  assert.deepEqual(prefillTarget(SPACES, 's2'), { kind: 'space', id: 's2' });
  assert.equal(prefillTarget(SPACES, 'missing'), null);
  assert.deepEqual(
    prefillTarget(SPACES, undefined, '/Users/me/Code/vega/'),
    { kind: 'space', id: 's1' },
  );
  assert.deepEqual(
    prefillTarget([...SPACES, { ...SPACES[0], id: 's3' }], 's3', SPACES[0].folder),
    { kind: 'space', id: 's3' },
  );
  assert.deepEqual(
    prefillTarget(SPACES, 'missing', '/Users/me/Code/new-one/'),
    { kind: 'folder', folder: { path: '/Users/me/Code/new-one', name: 'new-one', git: false } },
  );
  assert.equal(prefillTarget(SPACES, undefined, '  '), null);
});

test('starters map to program icons and agent.start params', () => {
  assert.equal(starterProgram(CLAUDE), 'claude');
  assert.equal(starterProgram(OPUS), 'claude');
  assert.equal(
    starterProgram({ id: 'tpl:deepseek', name: 'deepseek-flash', template: 'deepseek', command: ['opencode'] }),
    'opencode',
  );

  assert.deepEqual(
    buildStartParams({ kind: 'space', id: 's1' }, CLAUDE, '  run tests  '),
    { command: ['claude'], space: 's1', message: 'run tests' },
  );
  assert.deepEqual(
    buildStartParams(
      { kind: 'folder', folder: { path: '/Users/me/Code/new-one', name: 'new-one', git: false } },
      OPUS,
      '   ',
    ),
    { command: 'opus', folder: '/Users/me/Code/new-one' },
  );
});

test('models pick the remembered family, then the starter pick, then the first', () => {
  const models = [
    { family: 'opus', name: 'Opus', model: 'claude-opus-4-5' },
    { family: 'sonnet', name: 'Sonnet', model: 'claude-sonnet-4-5' },
  ];
  const withModels: Starter = { ...CLAUDE, models, pick: 'sonnet' };
  const noModels: Starter = CLAUDE;

  assert.deepEqual(modelChoices(null), { program: '', list: [], picked: null });
  assert.deepEqual(modelChoices(noModels, { claude: 'opus' }), {
    program: 'claude',
    list: [],
    picked: null,
  });

  assert.deepEqual(modelChoices({ ...withModels, pick: undefined }, {}), {
    program: 'claude',
    list: models,
    picked: models[0],
  });
  assert.equal(modelChoices(withModels, {}).picked, models[1]);
  assert.equal(modelChoices(withModels, { claude: 'opus' }).picked, models[0]);
  assert.equal(modelChoices(withModels, { codex: 'opus' }).picked, models[1]);
  assert.equal(modelChoices({ ...withModels, pick: 'missing' }, {}).picked, models[0]);
  assert.equal(modelChoices(withModels, { claude: 'missing' }).picked, models[0]);
});

test('agent.start sends the picked model only for an argv command', () => {
  const model = { family: 'opus', name: 'Opus', model: 'opus' };
  const withModels: Starter = { ...CLAUDE, models: [model], pick: 'opus' };
  const picked = modelChoices(withModels, {}).picked;

  assert.deepEqual(buildStartParams({ kind: 'space', id: 's1' }, withModels, '', picked), {
    command: ['claude'],
    space: 's1',
    model: 'opus',
  });
  assert.deepEqual(buildStartParams({ kind: 'space', id: 's1' }, withModels, '', null), {
    command: ['claude'],
    space: 's1',
  });
  assert.deepEqual(
    buildStartParams(
      { kind: 'space', id: 's1' },
      { ...withModels, template: 'opus', command: ['claude', '--model', 'opus'] },
      '',
      picked,
    ),
    { command: 'opus', space: 's1' },
  );
});

test('canStart needs an online machine, a target, a starter and no start in flight', () => {
  const base = {
    status: 'online' as const,
    stateLoaded: true,
    target: { kind: 'space' as const, id: 's1' },
    spaces: SPACES,
    starter: CLAUDE,
    starting: false,
    pendingAgent: false,
  };
  assert.equal(canStart(base), true);
  assert.equal(canStart({ ...base, status: 'offline' }), false);
  assert.equal(canStart({ ...base, status: 'connecting' }), false);
  assert.equal(canStart({ ...base, stateLoaded: false }), false);
  assert.equal(canStart({ ...base, target: null }), false);
  assert.equal(canStart({ ...base, target: { kind: 'space', id: 'gone' } }), false);
  assert.equal(canStart({ ...base, starter: null }), false);
  assert.equal(canStart({ ...base, starting: true }), false);
  assert.equal(canStart({ ...base, pendingAgent: true }), false);

  assert.equal(targetIsValid({ kind: 'folder', folder: folderFromPath('/tmp/x') }, SPACES), true);
  assert.equal(
    targetIsValid({ kind: 'folder', folder: { path: '', name: '', git: false } }, SPACES),
    false,
  );
});

test('start results, timeout detection and unsent message text', () => {
  assert.deepEqual(startOutcome({ terminal: 't1', message: null }), {
    kind: 'open',
    terminal: 't1',
  });
  assert.deepEqual(
    startOutcome({ terminal: 't1', message: { sent: true, reason: null } }),
    { kind: 'open', terminal: 't1' },
  );
  assert.deepEqual(
    startOutcome({ terminal: 't1', message: { sent: false, reason: 'not ready' } }),
    { kind: 'unsent', terminal: 't1', reason: 'not ready' },
  );

  assert.equal(mayHaveStarted(new Error('Request timed out: agent.start')), true);
  assert.equal(mayHaveStarted({ code: 'unavailable', message: 'Connection timed out' }), true);
  assert.equal(mayHaveStarted({ code: 'unavailable', message: 'Connection closed' }), true);
  assert.equal(mayHaveStarted({ code: 'unavailable', message: 'Not connected' }), false);
  assert.equal(mayHaveStarted({ code: 'not_found', message: 'no template x' }), false);
  assert.equal(errorMessage({ message: 'blocked by policy' }), 'blocked by policy');
  assert.equal(errorMessage(null), 'Unknown error');

  assert.equal(
    unsentMessage('not ready'),
    'The agent started, but the message was not sent: not ready. It is still in First message.',
  );
  assert.match(unsentMessage(null), /the agent did not take it/);

  assert.equal(
    paramsKey({ environment: 'mac', space: 's1', message: 'hi' }),
    paramsKey({ environment: 'mac', space: 's1', message: 'hi' }),
  );
  assert.notEqual(
    paramsKey({ environment: 'mac', space: 's1', message: 'hi' }),
    paramsKey({ environment: 'mac', space: 's2', message: 'hi' }),
  );
  assert.equal(paramsKey(undefined), '');
});

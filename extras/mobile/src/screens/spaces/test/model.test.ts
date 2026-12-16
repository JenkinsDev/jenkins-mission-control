import test from 'node:test';
import assert from 'node:assert/strict';
import type { EnvironmentInfo, State, Terminal } from '../../../core/protocol.ts';
import {
  buildSpaces,
  filterSpaces,
  lastSeenText,
  machineIcon,
  normalizeAgentStatus,
  sameSpaceModel,
} from '../model.ts';

const ENV: EnvironmentInfo = { id: 'mac', name: 'MacBook Pro', platform: 'darwin', version: '1' };

function terminal(overrides: Partial<Terminal> & { address: string }): Terminal {
  return {
    parent: null,
    space: null,
    tab: null,
    name: null,
    title: '',
    cwd: '/x',
    startedAt: null,
    program: null,
    template: null,
    status: null,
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
        id: 's1',
        name: 'Vega Omega',
        folder: '/x/vega',
        color: '#8ab4ff',
        tabs: [
          { id: 't1', name: 'main', terminals: ['a1', 'a2', 'a3'] },
          { id: 't2', name: '', terminals: [] },
        ],
      },
      {
        id: 's2',
        name: 'mission-control',
        folder: '/x/mc',
        color: 'ansi5',
        tabs: [{ id: 't3', name: 'board', terminals: [] }],
      },
    ],
    terminals,
    starters: [],
    kanban: { available: true },
  };
}

test('spaces keep document order and colours, and tabs carry their own agents', () => {
  const state = stateWith([
    terminal({
      address: 'a1',
      space: 's1',
      tab: 't1',
      name: 'Settlement replay',
      status: 'blocked',
    }),
    terminal({
      address: 'a2',
      space: 's1',
      tab: 't1',
      title: '✻ Power analysis',
      status: 'working',
      program: 'claude',
    }),
    terminal({
      address: 'a3',
      space: 's1',
      tab: 't1',
      title: 'Shell',
      status: null,
      program: 'fish',
    }),
    terminal({
      address: 'b1',
      space: 's1',
      tab: 't2',
      name: 'Research notes',
      status: 'done',
    }),
    terminal({
      address: 'c1',
      space: 's2',
      tab: 't3',
      name: 'Kanban priority view',
      status: 'error',
    }),
  ]);

  const spaces = buildSpaces(state);
  assert.deepEqual(
    spaces.map((space) => [space.id, space.name, space.folder, space.color]),
    [
      ['s1', 'Vega Omega', '/x/vega', '#8ab4ff'],
      ['s2', 'mission-control', '/x/mc', 'ansi5'],
    ],
  );
  assert.deepEqual(
    spaces[0].tabs.map((tab) => [tab.id, tab.name]),
    [
      ['t1', 'main'],
      ['t2', '2'],
    ],
  );
  assert.deepEqual(
    spaces[0].tabs[0].agents.map((agent) => [agent.address, agent.name, agent.status]),
    [
      ['a1', 'Settlement replay', 'blocked'],
      ['a2', 'Power analysis', 'working'],
    ],
  );
  assert.equal(spaces[0].tabs[1].agents[0].name, 'Research notes');
  assert.equal(spaces[0].tabs[1].agents[0].status, 'done');
  assert.equal(spaces[1].tabs[0].agents[0].status, 'blocked');
});

test('helpers sit under their lead, keep depth, and treat done as idle', () => {
  const state = stateWith([
    terminal({
      address: 'lead',
      space: 's1',
      tab: 't1',
      name: 'Power analysis',
      status: 'working',
      program: 'claude',
    }),
    terminal({
      address: 'kid1',
      parent: 'lead',
      space: 's1',
      tab: 't1',
      name: 'Read results',
      status: 'done',
      program: 'codex',
    }),
    terminal({
      address: 'kid2',
      parent: 'kid1',
      space: 's1',
      tab: 't1',
      name: 'Check numbers',
      status: 'blocked',
    }),
  ]);

  const agents = buildSpaces(state)[0].tabs[0].agents;
  assert.deepEqual(
    agents.map((agent) => [agent.address, agent.helper, agent.depth, agent.status]),
    [
      ['lead', false, 0, 'working'],
      ['kid1', true, 1, 'idle'],
      ['kid2', true, 2, 'blocked'],
    ],
  );
  assert.equal(normalizeAgentStatus(null, true), 'idle');
  assert.equal(normalizeAgentStatus('done', false), 'done');
  assert.equal(normalizeAgentStatus('error', false), 'blocked');
});

test('search filters spaces by space, folder, tab and agent name', () => {
  const spaces = buildSpaces(
    stateWith([
      terminal({ address: 'a1', space: 's1', tab: 't1', name: 'Settlement replay', status: 'blocked' }),
      terminal({ address: 'a2', space: 's1', tab: 't1', name: 'Power analysis', status: 'working' }),
      terminal({ address: 'b1', space: 's2', tab: 't3', name: 'Kanban priority view', status: 'done' }),
    ]),
  );

  assert.deepEqual(
    filterSpaces(spaces, 'vega').map((space) => space.id),
    ['s1'],
  );
  assert.deepEqual(
    filterSpaces(spaces, 'board').map((space) => space.id),
    ['s2'],
  );
  const power = filterSpaces(spaces, 'power');
  assert.equal(power.length, 1);
  assert.deepEqual(
    power[0].tabs[0].agents.map((agent) => agent.address),
    ['a2'],
  );
  assert.deepEqual(filterSpaces(spaces, 'nothing'), []);
  assert.equal(filterSpaces(spaces, '  ').length, 2);
});

test('last seen text and machine icons', () => {
  const now = 1_000_000;
  assert.equal(lastSeenText(null, now), null);
  assert.equal(lastSeenText(now - 20_000, now), 'last seen just now');
  assert.equal(lastSeenText(now - 60_000, now), 'last seen 1 minute ago');
  assert.equal(lastSeenText(now - 48 * 60_000, now), 'last seen 48 minutes ago');
  assert.equal(lastSeenText(now - 60 * 60_000, now), 'last seen 1 hour ago');
  assert.equal(lastSeenText(now - 5 * 24 * 60 * 60_000, now), 'last seen 5 days ago');
  assert.equal(machineIcon('darwin'), 'laptop');
  assert.equal(machineIcon('linux'), 'desk');
  assert.equal(machineIcon(null), 'desk');
});

test('space model equality notices an agent status change', () => {
  const first = buildSpaces(
    stateWith([
      terminal({ address: 'a1', space: 's1', tab: 't1', name: 'One', status: 'working' }),
    ]),
  )[0];
  const same = buildSpaces(
    stateWith([
      terminal({ address: 'a1', space: 's1', tab: 't1', name: 'One', status: 'working' }),
    ]),
  )[0];
  const changed = buildSpaces(
    stateWith([
      terminal({ address: 'a1', space: 's1', tab: 't1', name: 'One', status: 'blocked' }),
    ]),
  )[0];
  assert.equal(sameSpaceModel(first, same), true);
  assert.equal(sameSpaceModel(first, changed), false);
});

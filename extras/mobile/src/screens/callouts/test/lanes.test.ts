import test from 'node:test';
import assert from 'node:assert/strict';
import type { Callout, CalloutsSnapshot } from '../../../core/callouts.ts';
import { buildCalloutLanes, countOpenDecisions, joinNames } from '../lanes.ts';

function callout(overrides: Partial<Callout> & { id: number }): Callout {
  return {
    kind: 'note',
    agent: 't94',
    card: null,
    title: `Callout ${overrides.id}`,
    body: '',
    created_at: overrides.id * 1000,
    read_at: null,
    closed_at: null,
    answer: null,
    options: null,
    ...overrides,
  };
}

function snapshot(...machines: [string, boolean, Callout[]][]): CalloutsSnapshot {
  return {
    machines: machines.map(([machineId, online, callouts]) => ({
      machineId,
      machineName: `${machineId} name`,
      online,
      callouts,
      error: null,
    })),
  };
}

const ids = (items: { callout: Callout }[]) => items.map((item) => item.callout.id);

test('open decisions, unread notes and the rest go to their own lanes', () => {
  const lanes = buildCalloutLanes(
    snapshot([
      'mbp',
      true,
      [
        callout({ id: 6, kind: 'decision', options: ['Yes', 'No'] }),
        callout({ id: 5 }),
        callout({ id: 4, kind: 'decision', closed_at: 9, answer: 'Yes' }),
        callout({ id: 3, read_at: 9 }),
        callout({ id: 2, kind: 'decision', closed_at: 9 }),
      ],
    ]),
  );
  assert.deepEqual(ids(lanes.decisions), [6]);
  assert.deepEqual(ids(lanes.unread), [5]);
  assert.deepEqual(ids(lanes.earlier), [4, 3, 2]);
});

test('each lane is newest first across machines, and keeps the machine', () => {
  const lanes = buildCalloutLanes(
    snapshot(
      ['mbp', true, [callout({ id: 3, kind: 'decision', created_at: 300 }), callout({ id: 1, read_at: 5, created_at: 100 })]],
      ['mini', false, [callout({ id: 9, kind: 'decision', created_at: 500 }), callout({ id: 8, read_at: 5, created_at: 200 })]],
    ),
  );
  assert.deepEqual(
    lanes.decisions.map((item) => [item.machineId, item.callout.id, item.online, item.machineName]),
    [
      ['mini', 9, false, 'mini name'],
      ['mbp', 3, true, 'mbp name'],
    ],
  );
  assert.deepEqual(ids(lanes.earlier), [8, 1]);
});

test('an offline machine keeps its callouts in the lanes', () => {
  const lanes = buildCalloutLanes(snapshot(['mini', false, [callout({ id: 1 })]]));
  assert.equal(lanes.unread.length, 1);
  assert.equal(lanes.unread[0].online, false);
});

test('open decisions are counted on every machine', () => {
  const count = countOpenDecisions(
    snapshot(
      ['mbp', true, [callout({ id: 1, kind: 'decision' }), callout({ id: 2, kind: 'decision', closed_at: 1 })]],
      ['mini', false, [callout({ id: 1, kind: 'decision' }), callout({ id: 3 })]],
    ),
  );
  assert.equal(count, 2);
  assert.equal(countOpenDecisions({ machines: [] }), 0);
});

test('a chosen machine keeps only its own callouts in every lane', () => {
  const snapshotAll = snapshot(
    ['mbp', true, [callout({ id: 3, kind: 'decision' }), callout({ id: 1, read_at: 5 })]],
    ['mini', false, [callout({ id: 9, kind: 'decision' }), callout({ id: 8 })]],
  );
  const lanes = buildCalloutLanes(snapshotAll, 'mini');
  assert.deepEqual(ids(lanes.decisions), [9]);
  assert.deepEqual(ids(lanes.unread), [8]);
  assert.deepEqual(ids(lanes.earlier), []);
  assert.equal(lanes.decisions[0].machineId, 'mini');
  assert.equal(buildCalloutLanes(snapshotAll, 'gone').decisions.length, 0);
});

test('open decision counts can be taken for one machine', () => {
  const snapshotAll = snapshot(
    ['mbp', true, [callout({ id: 1, kind: 'decision' }), callout({ id: 2, kind: 'decision', closed_at: 1 })]],
    ['mini', false, [callout({ id: 1, kind: 'decision' })]],
  );
  assert.equal(countOpenDecisions(snapshotAll, 'mbp'), 1);
  assert.equal(countOpenDecisions(snapshotAll, 'mini'), 1);
  assert.equal(countOpenDecisions(snapshotAll, 'gone'), 0);
  assert.equal(countOpenDecisions(snapshotAll), 2);
});

test('names are joined the way a sentence lists them', () => {
  assert.equal(joinNames([]), '');
  assert.equal(joinNames(['t94']), 't94');
  assert.equal(joinNames(['t94', 't102']), 't94 and t102');
  assert.equal(joinNames(['t94', 't102', 't7']), 't94, t102 and t7');
});

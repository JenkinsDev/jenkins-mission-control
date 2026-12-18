import test from 'node:test';
import assert from 'node:assert/strict';
import { parsePlan, countChecks, cardIds, verdict } from './status.mjs';

const DAY = 24 * 60 * 60 * 1000;
const NOW = 1_800_000_000_000;

test('parsePlan reads the first non-empty line under Status', () => {
  assert.equal(parsePlan('# F\n## Status\n\nCOMPLETE\n'), 'COMPLETE');
  assert.equal(parsePlan('## Status\nIN PROGRESS\n'), 'IN PROGRESS');
  assert.equal(parsePlan('## Status\nPENDING\nrest'), 'PENDING');
  assert.equal(parsePlan('## Status\nIN PROGRESS. Approved on 2026-12-17.\n'), 'IN PROGRESS');
  assert.equal(parsePlan('## Status\nPENDING. Design round 19 is with David:\n'), 'PENDING');
  assert.equal(parsePlan('## Status\ncomplete\n'), 'COMPLETE');
});

test('parsePlan returns none without a Status section or text', () => {
  assert.equal(parsePlan(''), 'none');
  assert.equal(parsePlan('# F\n## Goal\nSomething\n'), 'none');
  assert.equal(parsePlan('## Status\n\n## Next\nCOMPLETE\n'), 'none');
  assert.equal(parsePlan('## Status\ncustom thing\n'), 'CUSTOM');
});

test('countChecks counts open and done items across texts', () => {
  const texts = [
    '- [ ] one\n  - [x] two\n    - [X] three\n- [x] four\nnot a task [ ]\n',
    '- [ ] five\n- [x] six\n',
  ];
  assert.deepEqual(countChecks(texts), { open: 2, done: 4 });
  assert.deepEqual(countChecks([]), { open: 0, done: 0 });
});

test('cardIds reads only the Cards section', () => {
  const plan = '# F\n## Goal\nSee MC-99\n## Cards\n- MC-1 and MC-2\n- MC-1\n## Status\nCOMPLETE\n';
  assert.deepEqual(cardIds(plan), ['MC-1', 'MC-2']);
  assert.deepEqual(cardIds('# F\n## Cards\nNone.\n'), []);
  assert.deepEqual(cardIds('# F\n## Goal\nSee MC-99\n'), []);
  assert.deepEqual(cardIds(''), []);
});

test('verdict: COMPLETE is done', () => {
  const out = verdict(
    { status: 'COMPLETE', hasPlan: true, open: 0, done: 3, cards: [], cardStateKnown: true, lastActivity: NOW },
    NOW,
    7,
  );
  assert.equal(out.verdict, 'done');
  assert.deepEqual(out.warnings, []);
});

test('verdict: open 0 and all cards done is done', () => {
  const out = verdict(
    {
      status: 'IN PROGRESS',
      hasPlan: true,
      open: 0,
      done: 2,
      cards: [{ id: 'MC-1', state: 'done' }, { id: 'MC-2', state: 'done' }],
      cardStateKnown: true,
      lastActivity: NOW,
    },
    NOW,
    7,
  );
  assert.equal(out.verdict, 'done');
  assert.deepEqual(out.warnings, ['PLAN says IN PROGRESS but nothing is left']);
});

test('verdict: no cards and open 0 is done even with no status', () => {
  const out = verdict(
    { status: 'PENDING', hasPlan: true, open: 0, done: 0, cards: [], cardStateKnown: true, lastActivity: NOW },
    NOW,
    7,
  );
  assert.equal(out.verdict, 'done');
  assert.deepEqual(out.warnings, ['PLAN says PENDING but nothing is left']);
});

test('verdict: active when work remains and recent', () => {
  const out = verdict(
    {
      status: 'IN PROGRESS',
      hasPlan: true,
      open: 2,
      done: 4,
      cards: [{ id: 'MC-1', state: 'done' }, { id: 'MC-2', state: 'open' }],
      cardStateKnown: true,
      lastActivity: NOW - 2 * DAY,
    },
    NOW,
    7,
  );
  assert.equal(out.verdict, 'active');
  assert.deepEqual(out.warnings, []);
});

test('verdict: stale when older than days and not done', () => {
  const info = {
    status: 'PENDING',
    hasPlan: true,
    open: 1,
    done: 0,
    cards: [],
    cardStateKnown: true,
    lastActivity: NOW - 8 * DAY,
  };
  assert.equal(verdict(info, NOW, 7).verdict, 'stale');
  assert.equal(verdict({ ...info, lastActivity: NOW - 7 * DAY }, NOW, 7).verdict, 'active');
});

test('verdict: COMPLETE warns about remaining work and undone cards', () => {
  const withOpen = verdict(
    { status: 'COMPLETE', hasPlan: true, open: 2, done: 0, cards: [], cardStateKnown: true, lastActivity: NOW },
    NOW,
    7,
  );
  assert.equal(withOpen.verdict, 'done');
  assert.match(withOpen.warnings.join('\n'), /PLAN says COMPLETE but 2 open items remain/);

  const withCard = verdict(
    {
      status: 'COMPLETE',
      hasPlan: true,
      open: 0,
      done: 0,
      cards: [{ id: 'MC-4', state: 'open' }],
      cardStateKnown: true,
      lastActivity: NOW,
    },
    NOW,
    7,
  );
  assert.equal(withCard.verdict, 'done');
  assert.match(withCard.warnings.join('\n'), /PLAN says COMPLETE but cards are not done: MC-4/);
});

test('verdict: missing plan, missing status and missing cards warn', () => {
  const noPlan = verdict(
    { status: 'none', hasPlan: false, open: 0, done: 0, cards: [], cardStateKnown: true, lastActivity: NOW },
    NOW,
    7,
  );
  assert.equal(noPlan.verdict, 'done');
  assert.deepEqual(noPlan.warnings, ['no PLAN.md']);

  const noStatus = verdict(
    { status: 'none', hasPlan: true, open: 1, done: 0, cards: [], cardStateKnown: true, lastActivity: NOW },
    NOW,
    7,
  );
  assert.equal(noStatus.verdict, 'active');
  assert.deepEqual(noStatus.warnings, ['no ## Status in PLAN.md']);

  const missing = verdict(
    {
      status: 'IN PROGRESS',
      hasPlan: true,
      open: 0,
      done: 1,
      cards: [{ id: 'MC-1', state: 'done' }, { id: 'MC-9', state: 'missing' }],
      cardStateKnown: true,
      lastActivity: NOW,
    },
    NOW,
    7,
  );
  assert.equal(missing.verdict, 'active');
  assert.deepEqual(missing.warnings, ['missing cards: MC-9']);
});

test('verdict: unknown card state does not make a folder done', () => {
  const out = verdict(
    {
      status: 'PENDING',
      hasPlan: true,
      open: 0,
      done: 0,
      cards: [{ id: 'MC-1', state: 'unknown' }],
      cardStateKnown: false,
      lastActivity: NOW - 10 * DAY,
    },
    NOW,
    7,
  );
  assert.equal(out.verdict, 'stale');
  assert.deepEqual(out.warnings, []);
});

test('verdict: archived card state counts as done when already resolved', () => {
  const out = verdict(
    {
      status: 'PENDING',
      hasPlan: true,
      open: 0,
      done: 0,
      cards: [{ id: 'MC-1', state: 'done' }],
      cardStateKnown: true,
      lastActivity: NOW,
    },
    NOW,
    7,
  );
  assert.equal(out.verdict, 'done');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import type { UsageMeter } from '../../../core/usage.ts';
import {
  ageText,
  buildMeterView,
  lastSeenText,
  limitLabel,
  machinesLabel,
  meterNote,
  meterTitle,
  resetLabel,
  sameMeterView,
  toolIcon,
  toolLabel,
} from '../format.ts';

function meter(overrides: Partial<UsageMeter> = {}): UsageMeter {
  return {
    key: 'claude\u0000account:me@example.com',
    tool: 'claude',
    account: 'me@example.com',
    plan: 'Max',
    machines: [
      { id: 'mac', name: 'MacBook Pro' },
      { id: 'desk', name: 'Desktop' },
    ],
    at: 900_000,
    state: 'ok',
    error: null,
    limits: [
      { name: '5-hour', left: 62.4, resets_at: 1_000_000 },
      { name: 'weekly', left: 28, resets_at: 1_100_000 },
    ],
    ...overrides,
  };
}

test('tool names and icons match the desktop', () => {
  assert.equal(toolLabel('claude'), 'Claude');
  assert.equal(toolLabel('codex'), 'Codex');
  assert.equal(toolLabel('antigravity'), 'Antigravity');
  assert.equal(toolLabel('opencode-go'), 'OpenCode Go');
  assert.equal(toolLabel('other'), 'other');
  assert.equal(toolIcon('opencode-go'), 'opencode');
  assert.equal(meterTitle(meter()), 'Claude Max');
  assert.equal(meterTitle(meter({ tool: 'opencode-go', plan: null })), 'OpenCode Go');
  assert.equal(meterTitle(meter({ tool: 'codex', plan: 'pro' })), 'Codex Pro');
});

test('machine labels name one machine and count shared ones', () => {
  assert.equal(machinesLabel([]), '');
  assert.equal(machinesLabel([{ id: 'mac', name: 'MacBook Pro' }]), 'MacBook Pro');
  assert.equal(
    machinesLabel([
      { id: 'mac', name: 'MacBook Pro' },
      { id: 'desk', name: 'Desktop' },
    ]),
    '2 machines',
  );
});

test('age of the reading', () => {
  const now = 10_000_000;
  assert.equal(ageText(null, now), '');
  assert.equal(ageText(now - 10_000, now), 'now');
  assert.equal(ageText(now - 5 * 60_000, now), '5m ago');
  assert.equal(ageText(now - 3 * 3600_000, now), '3h ago');
  assert.equal(ageText(now - 2 * 86400_000, now), '2d ago');
  assert.equal(lastSeenText(now - 48 * 60_000, now), 'last seen 48 minutes ago');
  assert.equal(lastSeenText(null, now), null);
});

test('reset wording uses the mock forms', () => {
  const now = new Date(2026, 0, 2, 13, 10, 0).getTime();
  assert.equal(resetLabel(null, now), null);
  assert.equal(resetLabel(now - 1000, now), 'now');
  assert.equal(resetLabel(new Date(2026, 0, 2, 16, 10, 0).getTime(), now), 'at 4:10 PM');
  assert.equal(resetLabel(new Date(2026, 0, 4, 13, 10, 0).getTime(), now), 'on Sunday');
  assert.equal(resetLabel(new Date(2026, 1, 1, 13, 10, 0).getTime(), now), 'on February 1');
});

test('limit names use mock words for the standard windows and desktop style otherwise', () => {
  assert.equal(limitLabel('5-hour'), 'This session');
  assert.equal(limitLabel('weekly'), 'This week');
  assert.equal(limitLabel('monthly'), 'This month');
  assert.equal(limitLabel('Gemini Models weekly'), 'Gemini · Week');
  assert.equal(limitLabel('monthly spend'), 'spend · Month');
  assert.equal(limitLabel(''), 'Limit');
});

test('meter notes are plain words, including stale errors and no key', () => {
  assert.equal(meterNote(meter()), null);
  assert.deepEqual(meterNote(meter({ state: 'no-limits', limits: [] })), {
    title: 'No subscription limits',
    detail: null,
  });
  assert.deepEqual(meterNote(meter({ state: 'no-access', tool: 'codex', limits: [] })), {
    title: 'No access',
    detail: null,
  });
  assert.deepEqual(meterNote(meter({ state: 'no-access', tool: 'opencode-go', limits: [] })), {
    title: 'Add a key',
    detail: 'See extras/herdr-usage/README.md',
  });
  assert.equal(
    meterNote(meter({ state: 'error', error: 'timed out' }))?.title,
    "Couldn't read: timed out",
  );
  assert.equal(meterNote(meter({ state: 'error', error: null }))?.title, "Couldn't read");
});

test('meter view keeps order, rounds percentages, dims stale bars, and compares by content', () => {
  const now = 1_000_000;
  const views = [
    buildMeterView(meter(), now),
    buildMeterView(meter({ key: 'codex', tool: 'codex', plan: 'Pro', account: null, limits: [] }), now),
  ];
  assert.deepEqual(
    views.map((view) => view.title),
    ['Claude Max', 'Codex Pro'],
  );
  assert.equal(views[0].machines, '2 machines');
  assert.equal(views[0].machineNames, 'MacBook Pro, Desktop');
  assert.equal(views[0].age, 'Read 1m ago');
  assert.equal(views[0].hasBars, true);
  assert.deepEqual(
    views[0].limits.map((limit) => [limit.label, limit.percent, limit.reset]),
    [
      ['This session', 62, 'now'],
      ['This week', 28, resetLabel(1_100_000, now)],
    ],
  );

  const stale = buildMeterView(meter({ state: 'error', error: 'timed out' }), now);
  assert.equal(stale.stale, true);
  assert.equal(stale.hasBars, true);
  assert.equal(stale.note?.title, "Couldn't read: timed out");
  assert.equal(sameMeterView(stale, buildMeterView(meter({ state: 'error', error: 'timed out' }), now)), true);
  assert.equal(sameMeterView(views[0], stale), false);
  assert.equal(sameMeterView(views[0], buildMeterView(meter(), now + 60_000)), false);
});

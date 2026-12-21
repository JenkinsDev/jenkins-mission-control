import test from 'node:test';
import assert from 'node:assert/strict';

import type { Alert, PostAction } from '../../core/alerts.ts';
import { NEEDS_YOU_CHANNEL, UPDATES_CHANNEL, alertContent, alertLink, parseAlertLink } from '../alert-links.ts';

function post(patch: Partial<Alert>, sound = true): PostAction {
  const alert: Alert = { id: 'x', kind: 'needs_you', terminal: 'w1:p2', callout: null, name: 'Fixer', title: null, since: 1, ...patch };
  return { machineId: 'env 1', machineName: 'Mac mini', alert, sound, tag: `env 1|${alert.id}` };
}

test('agent alerts link to the agent and round-trip', () => {
  const link = alertLink(post({}));
  assert.equal(link, 'missioncontrol://agent?environment=env%201&terminal=w1%3Ap2');
  assert.deepEqual(parseAlertLink(link!), { kind: 'agent', environment: 'env 1', terminal: 'w1:p2' });
});

test('callout alerts link to the callouts', () => {
  const link = alertLink(post({ kind: 'decision', terminal: null, callout: 42, title: 'Ship it?' }));
  assert.equal(link, 'missioncontrol://callouts?environment=env%201&callout=42');
  assert.deepEqual(parseAlertLink(link!), { kind: 'callouts', environment: 'env 1', callout: '42' });
});

test('other links are not alert links', () => {
  assert.equal(parseAlertLink('missioncontrol://pair?url=x&code=y'), null);
  assert.equal(parseAlertLink('missioncontrol://agent?environment=e'), null);
  assert.equal(parseAlertLink('missioncontrol://callouts?callout=1'), null);
  assert.equal(parseAlertLink('https://agent?environment=e&terminal=t'), null);
  assert.equal(parseAlertLink('missioncontrol://agent?environment=%E0%A4%A&terminal=t'), null);
});

test('content and channel for each kind', () => {
  assert.deepEqual(
    [alertContent(post({})).title, alertContent(post({})).body, alertContent(post({})).channel],
    ['Fixer needs you', 'On Mac mini', NEEDS_YOU_CHANNEL],
  );
  const finished = alertContent(post({ kind: 'finished' }, false));
  assert.deepEqual([finished.title, finished.channel], ['Fixer finished', UPDATES_CHANNEL]);
  const decision = alertContent(post({ kind: 'decision', terminal: null, callout: 3, title: 'Ship it?' }));
  assert.deepEqual([decision.title, decision.body], ['Ship it?', 'Decision from Fixer on Mac mini']);
  const note = alertContent(post({ kind: 'note', terminal: null, callout: 4, title: null }, false));
  assert.deepEqual([note.title, note.body, note.channel], ['A note from an agent', 'Note from Fixer on Mac mini', UPDATES_CHANNEL]);
  assert.deepEqual(alertContent(post({})).data, {
    link: 'missioncontrol://agent?environment=env%201&terminal=w1%3Ap2',
    environment: 'env 1',
    terminal: 'w1:p2',
  });
});

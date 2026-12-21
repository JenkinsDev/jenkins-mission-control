import test from 'node:test';
import assert from 'node:assert/strict';

import type { ConnectionSnapshot } from '../../../core/index.ts';
import { notificationDescription, permissionDescription } from '../status.ts';

function snapshot(patch: Partial<ConnectionSnapshot>): ConnectionSnapshot {
  return {
    status: 'online',
    epoch: 1,
    environment: { id: 'mac', name: 'Mac' },
    features: [],
    state: null,
    seenAt: null,
    error: null,
    ...patch,
  };
}

test('what each machine says about notifications', () => {
  assert.equal(notificationDescription(null), 'Known once it connects');
  assert.equal(notificationDescription(snapshot({ status: 'offline' })), 'Known once it connects');
  assert.equal(notificationDescription(snapshot({ features: ['state'] })), 'Update its bridge to get notifications');
  assert.equal(
    notificationDescription(snapshot({ features: ['alerts'] })),
    "Can't send notifications. It has no Firebase key.",
  );
  assert.equal(notificationDescription(snapshot({ features: ['alerts', 'push'] })), 'Can send notifications');
  // Features from the last connection still count while it is offline.
  assert.equal(
    notificationDescription(snapshot({ status: 'offline', features: ['alerts', 'push'] })),
    'Can send notifications',
  );
});

test('the permission line', () => {
  assert.equal(permissionDescription('granted'), 'Allowed on this phone');
  assert.equal(permissionDescription('ask'), 'Tap to allow them when an agent needs you');
  assert.equal(permissionDescription('settings'), 'Turned off. Tap to open Android settings.');
  assert.equal(permissionDescription('unknown'), undefined);
});

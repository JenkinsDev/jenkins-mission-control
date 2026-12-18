import test from 'node:test';
import assert from 'node:assert/strict';
import type { InboxCard, InboxSnapshot, InboxStatus } from '../../../core/inbox.ts';
import type { Terminal } from '../../../core/protocol.ts';
import { agentKey } from '../../../screens/callouts/agents.ts';
import { countStates, MAX_LANTERNS } from '../counts.ts';

function card(address: string, status: InboxStatus, environment = 'mbp', offline = false): InboxCard {
  return {
    key: `${environment}:${address}`,
    environment,
    environmentName: `${environment} name`,
    address,
    status,
    terminalStatus: 'working',
    offline,
    connection: offline ? 'offline' : 'online',
    name: address,
    title: '',
    message: null,
    spaceId: null,
    spaceName: '',
    tabId: null,
    tabName: '',
    tool: 'claude',
    since: null,
    terminal: { address, program: 'claude' } as unknown as Terminal,
    subs: [],
  } as InboxCard;
}

function inbox(...sections: InboxCard[][]): InboxSnapshot {
  return {
    sections: sections.map((cards, i) => ({ key: 'working', title: `Section ${i}`, cards })),
    machines: [],
  };
}

test('counts each state the way Home does', () => {
  const result = countStates(
    inbox([
      card('a', 'blocked'),
      card('b', 'stalled'),
      card('c', 'done'),
      card('d', 'working'),
      card('e', 'working'),
      card('f', 'idle'),
    ]),
  );
  assert.deepEqual(result.counts, { needs: 1, stalled: 1, read: 1, running: 2 });
});

test('counts an agent once even when it is in two sections', () => {
  const result = countStates(inbox([card('a', 'blocked')], [card('a', 'working')]));
  assert.deepEqual(result.counts, { needs: 1, stalled: 0, read: 0, running: 0 });
});

test('the same address on two machines is two agents', () => {
  const result = countStates(inbox([card('a', 'working', 'mbp'), card('a', 'working', 'studio')]));
  assert.equal(result.counts.running, 2);
});

test('leaves out agents on a machine that is offline', () => {
  const result = countStates(
    inbox([card('a', 'blocked', 'mbp', true), card('b', 'working', 'mbp', true), card('c', 'done', 'studio')]),
  );
  assert.deepEqual(result.counts, { needs: 0, stalled: 0, read: 1, running: 0 });
  assert.deepEqual(result.agents, [{ key: agentKey('studio', 'c'), state: 'read' }]);
});

test('an empty inbox counts nothing', () => {
  const result = countStates(inbox());
  assert.deepEqual(result.counts, { needs: 0, stalled: 0, read: 0, running: 0 });
  assert.deepEqual(result.agents, []);
});

test('lists agents for Lanterns in Home order, at most eight', () => {
  const cards = [
    card('r1', 'working'),
    card('r2', 'working'),
    card('d1', 'done'),
    card('s1', 'stalled'),
    card('n1', 'blocked'),
    card('r3', 'working'),
    card('r4', 'working'),
    card('r5', 'working'),
    card('r6', 'working'),
    card('n2', 'blocked'),
    card('i1', 'idle'),
  ];
  const result = countStates(inbox(cards));
  assert.equal(result.agents.length, MAX_LANTERNS);
  assert.deepEqual(
    result.agents.map((a) => a.key),
    ['n1', 'n2', 's1', 'd1', 'r1', 'r2', 'r3', 'r4'].map((a) => agentKey('mbp', a)),
  );
  assert.deepEqual(
    result.agents.map((a) => a.state),
    ['needs', 'needs', 'stalled', 'read', 'running', 'running', 'running', 'running'],
  );
  // The counts still cover every agent, not only the eight lanterns.
  assert.deepEqual(result.counts, { needs: 2, stalled: 1, read: 1, running: 6 });
});

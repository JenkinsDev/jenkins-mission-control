import test from 'node:test';
import assert from 'node:assert/strict';
import type { Callout, CalloutsSnapshot } from '../../../core/callouts.ts';
import type { InboxCard, InboxSnapshot, InboxStatus, InboxSubCard } from '../../../core/inbox.ts';
import type { Terminal } from '../../../core/protocol.ts';
import { rd } from '../../../ui/tokens.ts';
import { agentKey, type AgentIndex } from '../../callouts/agents.ts';
import {
  HOME_SECTIONS,
  buildHomeData,
  calloutsLink,
  visibleHelpers,
  type HomeHelper,
} from '../model.ts';

function card(address: string, status: InboxStatus, environment = 'mbp'): InboxCard {
  return {
    key: `${environment}:${address}`,
    environment,
    environmentName: `${environment} name`,
    address,
    status,
    terminalStatus: 'working',
    offline: false,
    connection: 'online',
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
  };
}

function inbox(...cards: InboxCard[]): InboxSnapshot {
  return { sections: [{ key: 'working', title: 'All', cards }], machines: [] };
}

function decision(id: number, agent: string, overrides: Partial<Callout> = {}): Callout {
  return {
    id,
    kind: 'decision',
    agent,
    card: null,
    title: `Decision ${id}`,
    body: '',
    created_at: id * 1000,
    read_at: null,
    closed_at: null,
    answer: null,
    options: ['Yes', 'No'],
    ...overrides,
  };
}

function callouts(list: Callout[], machineId = 'mbp'): CalloutsSnapshot {
  return {
    machines: [{ machineId, machineName: `${machineId} name`, online: true, callouts: list, error: null }],
  };
}

const NO_AGENTS: AgentIndex = new Map();
const NONE: CalloutsSnapshot = { machines: [] };

test('Agents uses the desktop Inbox lanes and counts', () => {
  const data = buildHomeData(
    inbox(
      card('a', 'blocked'),
      card('b', 'stalled'),
      card('c', 'done'),
      card('d', 'working'),
      card('e', 'idle'),
    ),
    NONE,
    NO_AGENTS,
  );
  assert.deepEqual(data.needs.map((agent) => agent.address), ['a', 'b']);
  assert.deepEqual(data.finished.map((agent) => agent.address), ['c']);
  assert.deepEqual(data.working.map((agent) => agent.address), ['d']);
  assert.deepEqual(data.idle.map((agent) => agent.address), ['e']);
  assert.deepEqual(data.counts, { needs: 2, finished: 1, working: 1, idle: 1 });
  assert.equal(data.link, null);
});

test('the Agent lanes are Needs you, Finished, Working and Idle in their colours', () => {
  assert.deepEqual(
    HOME_SECTIONS.map((section) => [section.key, section.title, section.color, section.countColor]),
    [
      ['needs', 'Needs you', rd.needs, rd.needs],
      ['finished', 'Finished', rd.read, rd.read],
      ['working', 'Working', rd.running, rd.running],
      ['idle', 'Idle', rd.idle, rd.muted],
    ],
  );
});

test('an open decision lifts an agent into Needs you and counts its decisions', () => {
  const data = buildHomeData(
    inbox(card('a', 'working'), card('b', 'done'), card('c', 'idle')),
    callouts([decision(7, 'a'), decision(8, 'b'), decision(9, 'b')]),
    NO_AGENTS,
  );
  assert.deepEqual(data.needs.map((agent) => agent.address), ['a', 'b']);
  assert.deepEqual(data.finished, []);
  assert.deepEqual(data.working, []);
  assert.deepEqual(data.idle.map((agent) => agent.address), ['c']);
  assert.equal(data.openDecisions.get(agentKey('mbp', 'a')), 1);
  assert.equal(data.openDecisions.get(agentKey('mbp', 'b')), 2);
  assert.equal(data.counts.needs, 2);
});

test('a closed decision does not lift an agent', () => {
  const data = buildHomeData(
    inbox(card('a', 'working')),
    callouts([decision(7, 'a', { closed_at: 10, answer: 'Yes' })]),
    NO_AGENTS,
  );
  assert.equal(data.needs.length, 0);
  assert.deepEqual(data.working.map((agent) => agent.address), ['a']);
  assert.equal(data.link, null);
});

test('a blocked agent with an open decision still shows once in Needs you', () => {
  const data = buildHomeData(
    inbox(card('a', 'blocked')),
    callouts([decision(7, 'a'), decision(8, 'a')]),
    NO_AGENTS,
  );
  assert.deepEqual(data.needs.map((agent) => agent.address), ['a']);
  assert.equal(data.counts.needs, 1);
  assert.equal(data.openDecisions.get(agentKey('mbp', 'a')), 2);
});

test('the link row counts open decisions and names each agent once, newest first', () => {
  const link = calloutsLink(
    callouts([decision(9, 't94'), decision(8, 't102'), decision(7, 't94'), decision(6, 't5', { closed_at: 1 })]),
    NO_AGENTS,
  );
  assert.deepEqual(link, {
    title: '3 decisions in Callouts',
    subtitle: 't94 and t102 are waiting on your answers',
  });
});

test('one decision reads in the singular', () => {
  assert.deepEqual(calloutsLink(callouts([decision(1, 't94')]), NO_AGENTS), {
    title: '1 decision in Callouts',
    subtitle: 't94 is waiting on your answer',
  });
});

test('the link row is gone when no decision is open', () => {
  assert.equal(calloutsLink(callouts([decision(1, 't94', { closed_at: 2, answer: 'Yes' })]), NO_AGENTS), null);
});

test('a chosen machine filters Agents, lane counts, open decisions and the link row', () => {
  const snapshot: CalloutsSnapshot = {
    machines: [
      { machineId: 'mbp', machineName: 'mbp name', online: true, callouts: [decision(1, 'a')], error: null },
      { machineId: 'mini', machineName: 'mini name', online: false, callouts: [decision(2, 'b')], error: null },
    ],
  };
  const all = buildHomeData(
    inbox(card('a', 'working', 'mbp'), card('b', 'done', 'mini')),
    snapshot,
    NO_AGENTS,
  );
  assert.deepEqual(all.needs.map((agent) => [agent.machineId, agent.address]), [['mbp', 'a'], ['mini', 'b']]);
  assert.equal(all.link?.title, '2 decisions in Callouts');

  const onlyMbp = buildHomeData(
    inbox(card('a', 'working', 'mbp'), card('b', 'done', 'mini')),
    snapshot,
    NO_AGENTS,
    'mbp',
  );
  assert.deepEqual(onlyMbp.needs.map((agent) => [agent.machineId, agent.address]), [['mbp', 'a']]);
  assert.deepEqual(onlyMbp.finished, []);
  assert.deepEqual(onlyMbp.counts, { needs: 1, finished: 0, working: 0, idle: 0 });
  assert.equal(onlyMbp.openDecisions.has(agentKey('mini', 'b')), false);
  assert.deepEqual(onlyMbp.link, {
    title: '1 decision in Callouts',
    subtitle: 'a is waiting on your answer',
  });
});

function sub(address: string, status: InboxStatus, message: string | null = null, environment = 'mbp'): InboxSubCard {
  return {
    key: `${environment}:${address}`,
    environment,
    address,
    status,
    name: `helper ${address}`,
    message,
    tool: 'claude',
    terminal: { address, program: 'claude' } as unknown as Terminal,
  };
}

test('helpers sit under their own lead, in order', () => {
  const lead = { ...card('a', 'working'), subs: [sub('a.2', 'blocked', 'Which file?'), sub('a.1', 'working'), sub('a.3', 'done')] };
  const other = { ...card('b', 'blocked'), subs: [sub('b.1', 'stalled')] };
  const data = buildHomeData(inbox(lead, other), NONE, NO_AGENTS);
  const aKey = data.working[0]!.key;
  const bKey = data.needs[0]!.key;
  assert.deepEqual(
    data.helpers.get(aKey)?.map((helper) => [helper.address, helper.status, helper.message]),
    [
      ['a.2', 'needs', 'Which file?'],
      ['a.1', 'running', null],
      ['a.3', 'idle', null],
    ],
  );
  assert.deepEqual(data.helpers.get(bKey)?.map((helper) => [helper.address, helper.status, helper.name]), [
    ['b.1', 'stalled', 'helper b.1'],
  ]);
  assert.equal(data.helpers.get(aKey)?.[0]?.environment, 'mbp');
  assert.equal(data.tools.get(aKey), 'claude');
});

test('a lead without helpers has none', () => {
  const data = buildHomeData(inbox(card('a', 'working')), NONE, NO_AGENTS);
  assert.equal(data.helpers.get(data.working[0]!.key), undefined);
  assert.equal(data.helpers.size, 0);
});

test('three helpers show, the rest fold behind +N more', () => {
  const list: HomeHelper[] = ['1', '2', '3', '4', '5'].map((address) => ({
    key: address,
    environment: 'mbp',
    address,
    status: 'running',
    name: address,
    message: null,
  }));
  const folded = visibleHelpers(list, false);
  assert.deepEqual(folded.shown.map((helper) => helper.address), ['1', '2', '3']);
  assert.equal(folded.moreLabel, '+2 more');
  const open = visibleHelpers(list, true);
  assert.equal(open.shown.length, 5);
  assert.equal(open.moreLabel, 'Show fewer');
  assert.equal(visibleHelpers(list.slice(0, 3), false).moreLabel, null);
});

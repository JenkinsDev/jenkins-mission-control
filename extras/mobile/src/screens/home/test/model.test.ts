import test from 'node:test';
import assert from 'node:assert/strict';
import type { Callout, CalloutsSnapshot } from '../../../core/callouts.ts';
import type { InboxCard, InboxSnapshot, InboxStatus, InboxSubCard } from '../../../core/inbox.ts';
import type { Terminal } from '../../../core/protocol.ts';
import type { AgentIndex } from '../../callouts/agents.ts';
import { buildHomeData, calloutsLink, visibleHelpers, type HomeHelper } from '../model.ts';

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

test('agents go to the lane for their status', () => {
  const data = buildHomeData(
    inbox(card('a', 'blocked'), card('b', 'stalled'), card('c', 'done'), card('d', 'working'), card('e', 'idle')),
    NONE,
    NO_AGENTS,
  );
  assert.deepEqual(data.waiting.map((agent) => agent.address), ['a']);
  assert.deepEqual(data.stalled.map((agent) => agent.address), ['b']);
  assert.deepEqual(data.readAgents.map((agent) => agent.address), ['c']);
  assert.deepEqual(data.running.map((agent) => agent.address), ['d']);
  assert.deepEqual(data.counts, { needs: 1, stalled: 1, read: 1, running: 1 });
  assert.equal(data.link, null);
});

test('callouts no longer fill Needs you or To read', () => {
  const note: Callout = { ...decision(5, 'c'), kind: 'note', options: null };
  const data = buildHomeData(
    inbox(card('a', 'working'), card('c', 'done')),
    callouts([decision(7, 'a'), note]),
    NO_AGENTS,
  );
  assert.equal(data.waiting.length, 0);
  assert.deepEqual(data.running.map((agent) => agent.address), ['a']);
  assert.deepEqual(data.counts, { needs: 0, stalled: 0, read: 1, running: 1 });
});

test('a blocked agent with an open decision still shows in Needs you', () => {
  const data = buildHomeData(inbox(card('a', 'blocked')), callouts([decision(7, 'a')]), NO_AGENTS);
  assert.deepEqual(data.waiting.map((agent) => agent.address), ['a']);
  assert.equal(data.counts.needs, 1);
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
  const aKey = data.running[0]!.key;
  const bKey = data.waiting[0]!.key;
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
});

test('a lead without helpers has none', () => {
  const data = buildHomeData(inbox(card('a', 'working')), NONE, NO_AGENTS);
  assert.equal(data.helpers.get(data.running[0]!.key), undefined);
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

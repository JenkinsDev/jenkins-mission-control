import test from 'node:test';
import assert from 'node:assert/strict';
import type { Callout, CalloutsSnapshot } from '../../../core/callouts.ts';
import type { InboxCard, InboxSnapshot, InboxStatus } from '../../../core/inbox.ts';
import type { Terminal } from '../../../core/protocol.ts';
import type { AgentIndex } from '../../callouts/agents.ts';
import { buildHomeData, calloutsLink } from '../model.ts';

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

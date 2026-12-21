import test from 'node:test';
import assert from 'node:assert/strict';
import { RpcError } from '../../../core/client.ts';
import { createKanbanApi, errorFrom, failure } from '../api.ts';
import type { KanbanResponse } from '../../../core/protocol.ts';

test('named routes build the contract paths and bodies', async () => {
  const calls: { method: string; path: string; body: unknown }[] = [];
  const api = createKanbanApi(async (method, path, body) => {
    calls.push({ method, path, body });
    return { status: method === 'DELETE' ? 204 : 200, body: null } as KanbanResponse;
  });
  await api.listProjects();
  await api.createProject('Vega Omega');
  await api.getBoard('VO');
  await api.createCard(4, 'Check numbers');
  await api.getCard('VO-35');
  await api.updateCard('VO-35', { title: 'New', description: 'Body', rev: 2 });
  await api.moveCard('VO-35', 7);
  await api.moveCard('VO-35', 7, 0);
  await api.addLink('needs', 'VO-35', 'VO-31');
  await api.deleteLink(9);
  await api.addNote('VO-35', 'you', 'A note');
  await api.updateNote(12, 'Edited');
  await api.deleteNote(12);
  await api.archiveCard('VO-35');
  await api.restoreCard('VO-35');
  await api.deleteCard('VO-35');
  await api.updateProject('VO', { name: 'Vega' });
  await api.updateProject('VO', { folder: '/p', archived: true });
  await api.deleteProject('VO');
  await api.createColumn('VO', 'Review');
  await api.updateColumn(4, { name: 'QA' });
  await api.updateColumn(4, { position: 0, done: true });
  await api.deleteColumn(4);
  await api.deleteColumn(4, 7);
  assert.deepEqual(
    calls.map((call) => `${call.method} ${call.path}`),
    [
      'GET /projects?archived=1',
      'POST /projects',
      'GET /projects/VO?archived=1',
      'POST /columns/4/cards',
      'GET /cards/VO-35',
      'PATCH /cards/VO-35',
      'POST /cards/VO-35/move',
      'POST /cards/VO-35/move',
      'POST /links',
      'DELETE /links/9',
      'POST /cards/VO-35/notes',
      'PATCH /notes/12',
      'DELETE /notes/12',
      'PATCH /cards/VO-35',
      'PATCH /cards/VO-35',
      'DELETE /cards/VO-35',
      'PATCH /projects/VO',
      'PATCH /projects/VO',
      'DELETE /projects/VO',
      'POST /projects/VO/columns',
      'PATCH /columns/4',
      'PATCH /columns/4',
      'DELETE /columns/4',
      'DELETE /columns/4?move_to=7',
    ],
  );
  assert.deepEqual(calls[3].body, { title: 'Check numbers' });
  assert.deepEqual(calls[6].body, { column_id: 7 });
  assert.deepEqual(calls[7].body, { column_id: 7, position: 0 });
  assert.deepEqual(calls[8].body, { kind: 'needs', from: 'VO-35', to: 'VO-31' });
  assert.deepEqual(calls[13].body, { archived: true });
  assert.deepEqual(calls[14].body, { archived: false });
  assert.deepEqual(calls[16].body, { name: 'Vega' });
  assert.deepEqual(calls[17].body, { folder: '/p', archived: true });
  assert.deepEqual(calls[19].body, { name: 'Review' });
  assert.deepEqual(calls[20].body, { name: 'QA' });
  assert.deepEqual(calls[21].body, { position: 0, done: true });
});

test('feature routes build the contract paths and bodies', async () => {
  const calls: { method: string; path: string; body: unknown }[] = [];
  const api = createKanbanApi(async (method, path, body) => {
    calls.push({ method, path, body });
    return { status: 200, body: null } as KanbanResponse;
  });
  await api.createFeature('MC', 'feature-flow', 'Feature flow');
  await api.updateFeature(7, { archived: true });
  await api.updateFeature(7, { archived: false });
  await api.setCardFeatures('MC-62', ['feature-flow', 'mobile']);
  await api.setCardFeatures('MC-62', []);
  assert.deepEqual(
    calls.map((call) => `${call.method} ${call.path}`),
    [
      'POST /projects/MC/features',
      'PATCH /features/7',
      'PATCH /features/7',
      'PATCH /cards/MC-62',
      'PATCH /cards/MC-62',
    ],
  );
  assert.deepEqual(calls.map((call) => call.body), [
    { slug: 'feature-flow', title: 'Feature flow' },
    { archived: true },
    { archived: false },
    { features: ['feature-flow', 'mobile'] },
    { features: [] },
  ]);
});

test('checklist item routes build the contract paths and bodies', async () => {
  const calls: { method: string; path: string; body: unknown }[] = [];
  const api = createKanbanApi(async (method, path, body) => {
    calls.push({ method, path, body });
    return { status: method === 'DELETE' ? 204 : 200, body: null } as KanbanResponse;
  });
  await api.addItems('MC-69', [
    { text: 'Add the item routes' },
    { text: 'Tick an item on the phone', kind: 'human_check' },
  ]);
  await api.updateItem(41, { state: 'done', note: 'Tests pass' });
  await api.updateItem(41, { state: 'open' });
  await api.updateItem(41, { text: 'Renamed', kind: 'check', position: 0 });
  assert.equal(await api.deleteItem(41), null);
  assert.deepEqual(
    calls.map((call) => `${call.method} ${call.path}`),
    [
      'POST /cards/MC-69/items',
      'PATCH /items/41',
      'PATCH /items/41',
      'PATCH /items/41',
      'DELETE /items/41',
    ],
  );
  assert.deepEqual(calls.map((call) => call.body), [
    {
      items: [
        { text: 'Add the item routes' },
        { text: 'Tick an item on the phone', kind: 'human_check' },
      ],
    },
    { state: 'done', note: 'Tests pass' },
    { state: 'open' },
    { text: 'Renamed', kind: 'check', position: 0 },
    undefined,
  ]);
});

test('error answers carry the server code and message', async () => {
  const api = createKanbanApi(async () => ({
    status: 409,
    body: { error: { code: 'conflict', message: 'Card VO-35 changed since you read it.' } },
  }));
  await assert.rejects(api.updateCard('VO-35', { rev: 1 }), (err: unknown) => {
    const apiError = errorFrom(err);
    assert.equal(apiError.code, 'conflict');
    assert.equal(apiError.status, 409);
    assert.equal(apiError.message, 'Card VO-35 changed since you read it.');
    return true;
  });
});

test('transport unavailability becomes offline', async () => {
  const api = createKanbanApi(async () => {
    throw new RpcError('unavailable', 'Kanban board is unavailable');
  });
  await assert.rejects(api.listProjects(), (err: unknown) => {
    assert.equal(errorFrom(err).code, 'offline');
    return true;
  });
});

test('204 answers have no body and failures name the action', async () => {
  const api = createKanbanApi(async () => ({ status: 204, body: null }));
  assert.equal(await api.deleteNote(3), null);
  let caught: unknown = null;
  try {
    await createKanbanApi(async () => ({
      status: 400,
      body: { error: { code: 'invalid', message: 'Title is required.' } },
    })).updateCard('VO-1', { title: '' });
  } catch (err) {
    caught = err;
  }
  assert.equal(failure('Saving the card', caught), 'Saving the card failed. Title is required.');
});

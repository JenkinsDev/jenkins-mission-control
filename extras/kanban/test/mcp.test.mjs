import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../src/store.mjs';
import { createHttpServer } from '../src/http.mjs';
import { INSTRUCTIONS } from '../src/mcp.mjs';

async function startHttp(t) {
  const store = openStore(':memory:');
  const { server, shutdown } = createHttpServer(store, { version: '0.1.0' });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const port = server.address().port;
  let closed = false;
  const close = async () => {
    if (closed) return;
    closed = true;
    shutdown();
    await new Promise((resolve) => server.close(() => resolve()));
    try {
      store.close();
    } catch {
      // Already closed.
    }
  };
  t.after(close);
  return { store, port, base: `http://127.0.0.1:${port}` };
}

async function postMcp(base, body, { raw = false } = {}) {
  const res = await fetch(`${base}/mcp`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: raw ? body : JSON.stringify(body),
  });
  const text = await res.text();
  let data = null;
  if (text.length > 0) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
  return { status: res.status, headers: res.headers, raw: text, data };
}

async function callTool(base, name, args) {
  const res = await postMcp(base, {
    jsonrpc: '2.0',
    id: 1,
    method: 'tools/call',
    params: args === undefined ? { name } : { name, arguments: args },
  });
  assert.equal(res.status, 200);
  assert.ok(res.data && res.data.result, `tool ${name} should return a result`);
  return res.data.result;
}

function assertToolSuccess(result, label) {
  assert.notEqual(result.isError, true, `${label} should not be an error`);
  assert.equal(result.content.length, 1);
  assert.equal(result.content[0].type, 'text');
  assert.equal(result.content[0].text, JSON.stringify(result.structuredContent));
  assert.ok(result.structuredContent && typeof result.structuredContent === 'object');
}

function assertToolError(result, pattern) {
  assert.equal(result.isError, true);
  assert.equal(result.content.length, 1);
  assert.equal(result.content[0].type, 'text');
  assert.match(result.content[0].text, pattern);
  assert.equal(result.structuredContent, undefined);
}

test('initialize version negotiation, notifications and ping', async (t) => {
  const { base } = await startHttp(t);
  const supported = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];

  for (const protocolVersion of supported) {
    const res = await postMcp(base, {
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion,
        capabilities: {},
        clientInfo: { name: 'test', version: '1' },
      },
    });
    assert.equal(res.status, 200);
    assert.equal(res.data.result.protocolVersion, protocolVersion);
    assert.deepEqual(res.data.result.capabilities, { tools: {} });
    assert.deepEqual(res.data.result.serverInfo, { name: 'mc-kanban', version: '0.1.0' });
    assert.equal(res.data.result.instructions, INSTRUCTIONS);
  }

  for (const params of [
    { protocolVersion: '1999-01-01', capabilities: {} },
    { capabilities: {} },
    undefined,
  ]) {
    const res = await postMcp(base, {
      jsonrpc: '2.0',
      id: 2,
      method: 'initialize',
      ...(params === undefined ? {} : { params }),
    });
    assert.equal(res.status, 200);
    assert.equal(res.data.result.protocolVersion, '2025-06-18');
  }

  let res = await postMcp(base, { jsonrpc: '2.0', method: 'notifications/initialized' });
  assert.equal(res.status, 202);
  assert.equal(res.raw, '');
  res = await postMcp(base, {
    jsonrpc: '2.0',
    method: 'notifications/cancelled',
    params: { requestId: 1 },
  });
  assert.equal(res.status, 202);
  assert.equal(res.raw, '');
  res = await postMcp(base, { jsonrpc: '2.0', method: 'notifications/unknown' });
  assert.equal(res.status, 202);
  assert.equal(res.raw, '');

  res = await postMcp(base, { jsonrpc: '2.0', id: 'p', method: 'ping' });
  assert.equal(res.status, 200);
  assert.deepEqual(res.data, { jsonrpc: '2.0', id: 'p', result: {} });
});

test('tools/list has the thirteen tools, schemas and annotations', async (t) => {
  const { base } = await startHttp(t);
  const res = await postMcp(base, { jsonrpc: '2.0', id: 1, method: 'tools/list' });
  assert.equal(res.status, 200);
  const tools = res.data.result.tools;
  assert.deepEqual(
    tools.map((tool) => tool.name),
    [
      'list_projects',
      'get_board',
      'get_card',
      'create_card',
      'update_card',
      'move_card',
      'add_note',
      'claim_card',
      'release_card',
      'set_priority',
      'link_cards',
      'unlink_cards',
      'archive_card',
    ],
  );
  const readTools = new Set(['list_projects', 'get_board', 'get_card']);
  for (const tool of tools) {
    assert.equal(typeof tool.description, 'string');
    assert.ok(tool.description.length > 0);
    assert.match(tool.description, /\.$/);
    assert.equal(tool.description.includes('\n'), false);
    assert.equal(tool.inputSchema.type, 'object');
    assert.equal(tool.inputSchema.additionalProperties, false);
    assert.ok(tool.inputSchema.properties);
    assert.equal('handler' in tool, false);
    if (readTools.has(tool.name)) {
      assert.deepEqual(tool.annotations, { readOnlyHint: true });
    } else {
      assert.equal(tool.annotations, undefined);
    }
  }
  assert.equal(tools.some((tool) => tool.name.includes('delete')), false);
});

test('every tool works once', async (t) => {
  const { base, store } = await startHttp(t);
  const board = store.createProject({ name: 'Mission Control', folder: '/tmp/work' });
  const todoId = board.columns[0].id;
  const doingId = board.columns[1].id;

  let result = await callTool(base, 'list_projects');
  assertToolSuccess(result, 'list_projects');
  assert.deepEqual(result.structuredContent, {
    projects: [{ id: 'MC', name: 'Mission Control', folder: '/tmp/work', cards: 0 }],
  });

  result = await callTool(base, 'get_board', { project: 'mc' });
  assertToolSuccess(result, 'get_board');
  assert.equal(result.structuredContent.project.id, 'MC');
  assert.equal(result.structuredContent.columns.length, 3);

  result = await callTool(base, 'create_card', { project: 'MC', title: 'MCP card' });
  assertToolSuccess(result, 'create_card');
  assert.equal(result.structuredContent.id, 'MC-1');
  assert.equal(result.structuredContent.column_id, todoId);
  assert.equal(result.structuredContent.rev, 1);

  result = await callTool(base, 'create_card', {
    project: 'MC',
    title: 'In done',
    column: 'DONE',
  });
  assertToolSuccess(result, 'create_card by name');
  assert.equal(result.structuredContent.id, 'MC-2');
  assert.equal(result.structuredContent.column_id, board.columns[2].id);

  result = await callTool(base, 'create_card', {
    project: 'MC',
    title: 'By id',
    column: doingId,
  });
  assertToolSuccess(result, 'create_card by id');
  assert.equal(result.structuredContent.id, 'MC-3');
  assert.equal(result.structuredContent.column_id, doingId);

  result = await callTool(base, 'get_card', { card: 'mc-1' });
  assertToolSuccess(result, 'get_card');
  assert.equal(result.structuredContent.id, 'MC-1');
  assert.deepEqual(result.structuredContent.project, {
    id: 'MC',
    name: 'Mission Control',
    folder: '/tmp/work',
  });
  assert.equal(result.structuredContent.column, 'To do');
  assert.deepEqual(result.structuredContent.notes, []);

  result = await callTool(base, 'update_card', {
    card: 'MC-1',
    rev: 1,
    title: 'Updated title',
    description: 'Details',
  });
  assertToolSuccess(result, 'update_card');
  assert.equal(result.structuredContent.rev, 2);
  assert.equal(result.structuredContent.title, 'Updated title');
  assert.equal(result.structuredContent.description, 'Details');

  result = await callTool(base, 'move_card', {
    card: 'MC-1',
    column: 'in progress',
    position: 0,
  });
  assertToolSuccess(result, 'move_card');
  assert.equal(result.structuredContent.column_id, doingId);
  assert.equal(result.structuredContent.position, 0);
  assert.equal(result.structuredContent.rev, 2);

  result = await callTool(base, 'add_note', {
    card: 'MC-1',
    body: 'Started',
    author: 'agent-1',
  });
  assertToolSuccess(result, 'add_note');
  assert.equal(result.structuredContent.author, 'agent-1');
  assert.equal(result.structuredContent.body, 'Started');

  result = await callTool(base, 'get_card', { card: 'MC-1' });
  assertToolSuccess(result, 'get_card with note');
  assert.equal(result.structuredContent.notes.length, 1);
  assert.equal(result.structuredContent.column, 'In progress');

  result = await callTool(base, 'claim_card', { card: 'MC-1', agent: 'term-42' });
  assertToolSuccess(result, 'claim_card');
  assert.equal(result.structuredContent.agent, 'term-42');
  assert.equal(result.structuredContent.rev, 2);

  result = await callTool(base, 'release_card', { card: 'MC-1' });
  assertToolSuccess(result, 'release_card');
  assert.equal(result.structuredContent.agent, null);

  result = await callTool(base, 'archive_card', { card: 'MC-1' });
  assertToolSuccess(result, 'archive_card');
  assert.equal(result.structuredContent.archived, true);
  assert.equal(result.structuredContent.rev, 2);

  result = await callTool(base, 'get_board', { project: 'MC' });
  const doingColumn = result.structuredContent.columns.find((column) => column.id === doingId);
  assert.equal(doingColumn.cards.some((card) => card.id === 'MC-1'), false);

  result = await callTool(base, 'get_card', { card: 'MC-1' });
  assert.equal(result.structuredContent.archived, true);
  assert.equal(result.structuredContent.notes.length, 1);
});

test('tool failures are normal results with isError, schema checks are invalid', async (t) => {
  const { base, store } = await startHttp(t);
  const board = store.createProject({ name: 'Errors' });
  store.createCard(board.columns[0].id, { title: 'Card' });

  let result = await callTool(base, 'get_card', { card: 'NOPE-99' });
  assertToolError(result, /was not found/);

  result = await callTool(base, 'create_card', { project: board.project.id });
  assertToolError(result, /Missing argument "title"/);

  result = await callTool(base, 'create_card', {
    project: board.project.id,
    title: 'X',
    unknown: true,
  });
  assertToolError(result, /Unknown argument "unknown"/);

  result = await callTool(base, 'update_card', { card: 'ER-1', rev: 1 });
  assertToolError(result, /at least one/);

  result = await callTool(base, 'update_card', {
    card: 'ER-1',
    rev: '1',
    title: 'X',
  });
  assertToolError(result, /wrong type/);

  result = await callTool(base, 'move_card', { card: 'ER-1', column: 'Nope' });
  assertToolError(result, /was not found/);

  result = await callTool(base, 'claim_card', { card: 'ER-1', agent: 42 });
  assertToolError(result, /wrong type/);

  await callTool(base, 'archive_card', { card: 'ER-1' });
  result = await callTool(base, 'claim_card', { card: 'ER-1', agent: 'term-1' });
  assertToolError(result, /archived/);
});

test('JSON-RPC errors, bad JSON, bad envelopes, batches and method rules', async (t) => {
  const { base } = await startHttp(t);

  let res = await postMcp(base, {
    jsonrpc: '2.0',
    id: 7,
    method: 'does/not/exist',
  });
  assert.equal(res.status, 200);
  assert.equal(res.data.id, 7);
  assert.equal(res.data.error.code, -32601);

  res = await postMcp(base, '{broken', { raw: true });
  assert.equal(res.status, 200);
  assert.equal(res.data.id, null);
  assert.equal(res.data.error.code, -32700);

  res = await postMcp(base, '42', { raw: true });
  assert.equal(res.status, 200);
  assert.equal(res.data.error.code, -32600);

  res = await postMcp(base, { jsonrpc: '1.0', id: 1, method: 'ping' });
  assert.equal(res.data.error.code, -32600);

  res = await postMcp(base, { jsonrpc: '2.0', id: 1 });
  assert.equal(res.data.error.code, -32600);

  res = await postMcp(base, { jsonrpc: '2.0', id: {}, method: 'ping' });
  assert.equal(res.data.error.code, -32600);

  res = await postMcp(base, [
    { jsonrpc: '2.0', id: 1, method: 'ping' },
    { jsonrpc: '2.0', id: 2, method: 'tools/list' },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 3, method: 'unknown/method' },
  ]);
  assert.equal(res.status, 200);
  assert.ok(Array.isArray(res.data));
  assert.equal(res.data.length, 3);
  assert.deepEqual(res.data[0], { jsonrpc: '2.0', id: 1, result: {} });
  assert.equal(res.data[1].id, 2);
  assert.ok(Array.isArray(res.data[1].result.tools));
  assert.equal(res.data[2].id, 3);
  assert.equal(res.data[2].error.code, -32601);

  res = await postMcp(base, [
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', method: 'notifications/other' },
  ]);
  assert.equal(res.status, 202);
  assert.equal(res.raw, '');

  res = await postMcp(base, []);
  assert.equal(res.status, 200);
  assert.ok(Array.isArray(res.data));
  assert.equal(res.data[0].error.code, -32600);

  const getRes = await fetch(`${base}/mcp`, { method: 'GET' });
  assert.equal(getRes.status, 405);
  assert.equal(getRes.headers.get('allow'), 'POST');
  const deleteRes = await fetch(`${base}/mcp`, { method: 'DELETE' });
  assert.equal(deleteRes.status, 405);
  assert.equal(deleteRes.headers.get('allow'), 'POST');
});

test('priority and link tools', async (t) => {
  const { base, store } = await startHttp(t);
  const board = store.createProject({ name: 'Agent Links', key: 'AL' });
  store.createCard(board.columns[0].id, { title: 'First' });
  store.createCard(board.columns[0].id, { title: 'Second' });

  let result = await callTool(base, 'set_priority', { card: 'AL-1', priority: 'high' });
  assertToolSuccess(result, 'set_priority');
  assert.equal(result.structuredContent.priority, 'high');
  result = await callTool(base, 'set_priority', { card: 'AL-1', priority: 'none' });
  assert.equal(result.structuredContent.priority, null);
  assertToolError(await callTool(base, 'set_priority', { card: 'AL-1', priority: 'P0' }), /Priority must be/);

  result = await callTool(base, 'create_card', { project: 'AL', title: 'Third', priority: 'urgent' });
  assert.equal(result.structuredContent.priority, 'urgent');
  assertToolError(
    await callTool(base, 'create_card', { project: 'AL', title: 'Fourth', priority: 'P0' }),
    /Priority must be/,
  );
  result = await callTool(base, 'get_board', { project: 'AL' });
  assert.deepEqual(
    result.structuredContent.columns[0].cards.map((card) => card.priority),
    [null, null, 'urgent'],
  );

  const needs = { card: 'AL-2', kind: 'needs', other: 'AL-1' };
  assertToolSuccess(await callTool(base, 'link_cards', needs), 'link_cards');
  assertToolError(
    await callTool(base, 'link_cards', { card: 'AL-1', kind: 'needs', other: 'AL-2' }),
    /wait for each other/,
  );
  result = await callTool(base, 'get_card', { card: 'AL-2' });
  assert.deepEqual(result.structuredContent.waiting_on, ['AL-1']);
  store.moveCard('AL-1', { column_id: board.columns[2].id });
  result = await callTool(base, 'get_card', { card: 'AL-2' });
  assert.deepEqual(result.structuredContent.waiting_on, []);

  assertToolError(
    await callTool(base, 'unlink_cards', { card: 'AL-1', kind: 'needs', other: 'AL-2' }),
    /not linked that way/,
  );
  result = await callTool(base, 'unlink_cards', needs);
  assert.deepEqual(result.structuredContent.links, []);
  await callTool(base, 'link_cards', { card: 'AL-2', kind: 'goes_with', other: 'AL-1' });
  result = await callTool(base, 'unlink_cards', { card: 'AL-2', kind: 'goes_with', other: 'AL-1' });
  assertToolSuccess(result, 'unlink goes_with');
  assertToolError(
    await callTool(base, 'link_cards', { ...needs, kind: 'blocks' }),
    /needs or goes_with/,
  );
});

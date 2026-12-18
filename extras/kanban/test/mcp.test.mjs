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
  assert.notEqual(result.isError, true, `${label} should not be an error: ${result.content?.[0]?.text}`);
  assert.equal(result.content.length, 1);
  assert.equal(result.content[0].type, 'text');
  assert.equal(result.structuredContent, undefined);
  return result.content[0].text;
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

test('tools/list has the twenty-one tools, schemas and annotations', async (t) => {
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
      'create_cards',
      'update_card',
      'move_card',
      'add_note',
      'claim_card',
      'release_card',
      'start_card',
      'finish_card',
      'set_priority',
      'link_cards',
      'unlink_cards',
      'archive_card',
      'create_feature',
      'archive_feature',
      'set_card_features',
      'post_callout',
      'close_callout',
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
  const postCallout = tools.find((tool) => tool.name === 'post_callout');
  assert.equal(postCallout.inputSchema.properties.options.type, 'array');
  assert.equal(postCallout.inputSchema.properties.options.items.type, 'string');
  assert.match(postCallout.inputSchema.properties.options.description, /here/);
  assert.equal(postCallout.inputSchema.properties.multiple.type, 'boolean');
  assert.match(postCallout.inputSchema.properties.multiple.description, /more than one/);
});

test('every tool works once', async (t) => {
  const { base, store } = await startHttp(t);
  const board = store.createProject({ name: 'Mission Control', folder: '/tmp/work' });
  const doingId = board.columns[1].id;

  let text = assertToolSuccess(await callTool(base, 'list_projects'), 'list_projects');
  assert.equal(text, '- MC Mission Control, 0 cards, /tmp/work');

  text = assertToolSuccess(await callTool(base, 'get_board', { project: 'mc' }), 'get_board');
  assert.equal(
    text,
    '# MC Mission Control\nFolder: /tmp/work\n\n## To do (0)\n\n## In progress (0)\n\n## Done (0, done column, not shown)',
  );

  text = assertToolSuccess(await callTool(base, 'create_card', { project: 'MC', title: 'MCP card' }), 'create_card');
  assert.equal(text, 'Created MC-1 in To do.');
  text = assertToolSuccess(
    await callTool(base, 'create_card', { project: 'MC', title: 'In done', column: 'DONE' }),
    'create_card by name',
  );
  assert.equal(text, 'Created MC-2 in Done.');
  text = assertToolSuccess(
    await callTool(base, 'create_card', { project: 'MC', title: 'By id', column: doingId }),
    'create_card by id',
  );
  assert.equal(text, 'Created MC-3 in In progress.');

  text = assertToolSuccess(await callTool(base, 'get_card', { card: 'mc-1' }), 'get_card');
  assert.equal(
    text,
    '# MC-1 MCP card\nProject: MC Mission Control\nFolder: /tmp/work\nColumn: To do\nrev: 1',
  );

  text = assertToolSuccess(
    await callTool(base, 'update_card', { card: 'MC-1', rev: 1, title: 'Updated title', description: 'Details' }),
    'update_card',
  );
  assert.equal(text, 'Updated MC-1 (rev 2).');

  text = assertToolSuccess(
    await callTool(base, 'move_card', { card: 'MC-1', column: 'in progress', position: 0 }),
    'move_card',
  );
  assert.equal(text, 'Moved MC-1 to In progress.');
  assert.equal(store.getCard('MC-1').position, 0);

  text = assertToolSuccess(
    await callTool(base, 'add_note', { card: 'mc-1', body: 'Started\nsecond line', author: 'agent-1' }),
    'add_note',
  );
  assert.equal(text, 'Added a note to MC-1.');

  text = assertToolSuccess(await callTool(base, 'claim_card', { card: 'MC-1', agent: 'term-42' }), 'claim_card');
  assert.equal(text, 'MC-1 is claimed by term-42.');

  text = assertToolSuccess(await callTool(base, 'get_card', { card: 'MC-1' }), 'get_card full');
  const lines = text.split('\n');
  assert.deepEqual(lines.slice(0, 6), [
    '# MC-1 Updated title',
    'Project: MC Mission Control',
    'Folder: /tmp/work',
    'Column: In progress',
    'Agent: term-42',
    'rev: 2',
  ]);
  assert.deepEqual(lines.slice(6, 10), ['', 'Details', '', '## Notes (1)']);
  assert.match(lines[10], /^- agent-1, \d{4}-\d\d-\d\d \d\d:\d\d: Started$/);
  assert.equal(lines[11], '  second line');

  text = assertToolSuccess(await callTool(base, 'release_card', { card: 'MC-1' }), 'release_card');
  assert.equal(text, 'Released MC-1.');
  assert.equal(store.getCard('MC-1').agent, null);

  text = assertToolSuccess(await callTool(base, 'archive_card', { card: 'MC-1' }), 'archive_card');
  assert.equal(text, 'Archived MC-1.');

  text = assertToolSuccess(await callTool(base, 'get_board', { project: 'MC' }), 'get_board after');
  assert.equal(text.includes('MC-1 '), false);
  assert.match(text, /## In progress \(1\)\n- MC-3 By id/);

  text = assertToolSuccess(await callTool(base, 'get_card', { card: 'MC-1' }), 'get_card archived');
  assert.match(text, /\nArchived\nrev: 2\n/);
});

test('get_board hides done cards unless asked, and shows priority, agent and links', async (t) => {
  const { base, store } = await startHttp(t);
  const board = store.createProject({ name: 'Board Text', key: 'BT' });
  const [todo, , done] = board.columns;
  store.createCard(done.id, { title: 'Finished one' });
  store.createCard(todo.id, { title: 'Open one', priority: 'high' });
  store.createCard(todo.id, { title: 'Waiting one' });
  store.createCard(todo.id, { title: 'Partner' });
  store.updateCard('BT-2', { agent: 't9' });
  store.addLink({ kind: 'needs', from: 'BT-3', to: 'BT-2' });
  store.addLink({ kind: 'needs', from: 'BT-3', to: 'BT-1' });
  store.addLink({ kind: 'with', from: 'BT-3', to: 'BT-4' });

  let text = assertToolSuccess(await callTool(base, 'get_board', { project: 'BT' }), 'get_board');
  assert.equal(
    text,
    [
      '# BT Board Text',
      '',
      '## To do (3)',
      '- BT-2 Open one [high] @t9',
      '- BT-3 Waiting one needs BT-2, goes with BT-4',
      '- BT-4 Partner goes with BT-3',
      '',
      '## In progress (0)',
      '',
      '## Done (1, done column, not shown)',
    ].join('\n'),
  );
  text = assertToolSuccess(await callTool(base, 'get_board', { project: 'BT', done: true }), 'get_board done');
  assert.match(text, /## Done \(1, done column\)\n- BT-1 Finished one$/);

  text = assertToolSuccess(await callTool(base, 'get_card', { card: 'BT-3' }), 'get_card links');
  assert.match(text, /\nWaiting on: BT-2\nNeeds: BT-2, BT-1\nGoes with: BT-4\nrev: 1$/);
  text = assertToolSuccess(await callTool(base, 'get_card', { card: 'BT-2' }), 'get_card needed by');
  assert.match(text, /\nNeeded by: BT-3\n/);
});

test('get_card with a list of cards', async (t) => {
  const { base, store } = await startHttp(t);
  const board = store.createProject({ name: 'List Cards', key: 'LC' });
  store.createCard(board.columns[0].id, { title: 'One' });
  store.createCard(board.columns[0].id, { title: 'Two' });

  const text = assertToolSuccess(await callTool(base, 'get_card', { cards: ['LC-1', 'lc-2'] }), 'get_card list');
  const parts = text.split('\n\n---\n\n');
  assert.equal(parts.length, 2);
  assert.match(parts[0], /^# LC-1 One\n/);
  assert.match(parts[1], /^# LC-2 Two\n/);

  assertToolError(await callTool(base, 'get_card', {}), /exactly one of card and cards/);
  assertToolError(await callTool(base, 'get_card', { card: 'LC-1', cards: ['LC-2'] }), /exactly one/);
  assertToolError(await callTool(base, 'get_card', { cards: [] }), /1 to 20/);
  assertToolError(
    await callTool(base, 'get_card', { cards: Array.from({ length: 21 }, () => 'LC-1') }),
    /1 to 20/,
  );
  assertToolError(await callTool(base, 'get_card', { cards: [1] }), /as strings/);
  assertToolError(await callTool(base, 'get_card', { cards: ['LC-1', 'LC-9'] }), /LC-9 was not found/);
});

test('start_card and finish_card', async (t) => {
  const { base, store } = await startHttp(t);
  const board = store.createProject({ name: 'Work Flow', key: 'WF' });
  const [todo, doing, done] = board.columns;
  store.createCard(todo.id, { title: 'Job' });
  store.createCard(todo.id, { title: 'Other' });
  store.addLink({ kind: 'needs', from: 'WF-1', to: 'WF-2' });

  let text = assertToolSuccess(
    await callTool(base, 'start_card', { card: 'wf-1', agent: 't9', note: 'Starting the job.' }),
    'start_card',
  );
  const [summary, rest] = text.split('\n\n');
  assert.equal(summary, 'Started WF-1: claimed by t9, moved to In progress, note added.');
  assert.match(rest, /^# WF-1 Job\n/);
  assert.match(text, /\nAgent: t9\n/);
  assert.match(text, /\nWaiting on: WF-2\n/);
  assert.match(text, /- t9, [^:]+:\d\d: Starting the job\.$/m);
  let card = store.getCard('WF-1');
  assert.equal(card.column_id, doing.id);
  assert.equal(card.agent, 't9');
  assert.equal(card.notes.length, 1);

  // Starting again by the same agent doesn't move it and still adds the note.
  text = assertToolSuccess(
    await callTool(base, 'start_card', { card: 'WF-1', agent: 't9', note: 'Again.' }),
    'start_card again',
  );
  assert.match(text, /^Started WF-1: claimed by t9, note added\.\n/);

  // Another agent is refused and nothing changes.
  assertToolError(
    await callTool(base, 'start_card', { card: 'WF-1', agent: 't4', note: 'Mine now.' }),
    /WF-1 is claimed by t9\. Use claim_card to take it over\./,
  );
  assertToolError(
    await callTool(base, 'finish_card', { card: 'WF-1', agent: 't4', note: 'Done.' }),
    /claimed by t9/,
  );
  assert.equal(store.getCard('WF-1').notes.length, 2);

  // Bad input is refused before anything changes.
  assertToolError(
    await callTool(base, 'start_card', { card: 'WF-2', agent: 't9', note: 'x', column: 'Nope' }),
    /was not found/,
  );
  assertToolError(await callTool(base, 'start_card', { card: 'WF-2', agent: 't9', note: '' }), /Note body/);
  assertToolError(await callTool(base, 'start_card', { card: 'WF-2', agent: '', note: 'x' }), /Agent cannot be empty/);
  assert.equal(store.getCard('WF-2').agent, null);
  assert.equal(store.getCard('WF-2').notes.length, 0);

  // A column given by name.
  text = assertToolSuccess(
    await callTool(base, 'start_card', { card: 'WF-2', agent: 't5', note: 'Go.', column: 'to do' }),
    'start_card column',
  );
  assert.match(text, /^Started WF-2: claimed by t5, note added\.\n/);

  text = assertToolSuccess(
    await callTool(base, 'finish_card', { card: 'WF-1', agent: 't9', note: 'Built and tested.' }),
    'finish_card',
  );
  assert.equal(text, 'Finished WF-1: note added, moved to Done, released.');
  card = store.getCard('WF-1');
  assert.equal(card.column_id, done.id);
  assert.equal(card.agent, null);
  assert.equal(card.notes.at(-1).body, 'Built and tested.');
  assert.equal(card.notes.at(-1).author, 't9');

  // Finishing a card nobody claimed works and says nothing about releasing.
  store.createCard(todo.id, { title: 'Unclaimed' });
  text = assertToolSuccess(
    await callTool(base, 'finish_card', { card: 'WF-3', agent: 't9', note: 'Done.', column: doing.id }),
    'finish_card unclaimed',
  );
  assert.equal(text, 'Finished WF-3: note added, moved to In progress.');

  // Archived cards are refused.
  store.updateCard('WF-3', { archived: true });
  assertToolError(await callTool(base, 'start_card', { card: 'WF-3', agent: 't9', note: 'x' }), /archived/);
});

test('start_card without an In progress column and finish_card without a done column', async (t) => {
  const { base, store } = await startHttp(t);
  const board = store.createProject({ name: 'Odd Board', key: 'OB' });
  const [todo, doing, done] = board.columns;
  store.updateColumn(doing.id, { name: 'Doing' });
  store.updateColumn(done.id, { done: false });
  store.createCard(todo.id, { title: 'Card' });

  let text = assertToolSuccess(
    await callTool(base, 'start_card', { card: 'OB-1', agent: 't9', note: 'Go.' }),
    'start_card stays',
  );
  assert.match(text, /^Started OB-1: claimed by t9, note added\.\n/);
  assert.equal(store.getCard('OB-1').column_id, todo.id);

  assertToolError(
    await callTool(base, 'finish_card', { card: 'OB-1', agent: 't9', note: 'Done.' }),
    /Project OB has no done column\. Name one with column\./,
  );
  assert.equal(store.getCard('OB-1').notes.length, 1);
  assert.equal(store.getCard('OB-1').agent, 't9');
});

test('create_cards creates cards and needs links in one call', async (t) => {
  const { base, store } = await startHttp(t);
  const board = store.createProject({ name: 'Bulk Cards', key: 'BC' });
  store.createCard(board.columns[0].id, { title: 'Existing' });

  const text = assertToolSuccess(
    await callTool(base, 'create_cards', {
      project: 'bc',
      cards: [
        { title: 'First', priority: 'high', needs: ['bc-1'] },
        { title: 'Second', description: 'More', column: 'In progress', needs: [1, 1] },
        { title: 'Third', needs: [1, 2, 'BC-1'] },
      ],
    }),
    'create_cards',
  );
  assert.equal(
    text,
    [
      '- BC-2 First (To do)',
      '- BC-3 Second (In progress)',
      '- BC-4 Third (To do)',
      '- BC-2 needs BC-1',
      '- BC-3 needs BC-2',
      '- BC-4 needs BC-2',
      '- BC-4 needs BC-3',
      '- BC-4 needs BC-1',
    ].join('\n'),
  );
  assert.equal(store.getCard('BC-2').priority, 'high');
  assert.equal(store.getCard('BC-3').description, 'More');
  assert.equal(store.getBoard('BC').links.length, 5);

  const before = store.getBoard('BC');
  const count = () => store.getBoard('BC').columns.flatMap((column) => column.cards).length;
  const cardsBefore = count();
  for (const [cards, pattern] of [
    [[], /1 to 30/],
    [Array.from({ length: 31 }, () => ({ title: 'x' })), /1 to 30/],
    [[{ title: 'ok' }, { title: '' }], /Card title/],
    [[{ title: 'ok' }, { title: 'x', column: 'Nope' }], /was not found/],
    [[{ title: 'x', needs: [1] }], /earlier card of this call, 1 to 0/],
    [[{ title: 'a' }, { title: 'x', needs: [2] }], /1 to 1/],
    [[{ title: 'x', needs: ['BC-99'] }], /BC-99 was not found/],
    [[{ title: 'x', priority: 'P0' }], /Priority must be/],
    [[{ title: 'x', extra: true }], /Unknown field "extra" in cards\[1\]/],
    [['nope'], /cards\[1\] must be an object/],
  ]) {
    assertToolError(await callTool(base, 'create_cards', { project: 'BC', cards }), pattern);
  }
  assert.equal(count(), cardsBefore);
  assert.equal(store.getBoard('BC').links.length, before.links.length);

  store.updateCard('BC-1', { archived: true });
  assertToolError(
    await callTool(base, 'create_cards', { project: 'BC', cards: [{ title: 'x', needs: ['BC-1'] }] }),
    /BC-1 is archived/,
  );
  assert.equal(count(), cardsBefore - 1);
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

  let text = assertToolSuccess(await callTool(base, 'set_priority', { card: 'AL-1', priority: 'high' }), 'set_priority');
  assert.equal(text, 'AL-1 priority is high.');
  text = assertToolSuccess(await callTool(base, 'set_priority', { card: 'AL-1', priority: 'none' }), 'set_priority none');
  assert.equal(text, 'AL-1 has no priority.');
  assertToolError(await callTool(base, 'set_priority', { card: 'AL-1', priority: 'P0' }), /Priority must be/);

  await callTool(base, 'create_card', { project: 'AL', title: 'Third', priority: 'urgent' });
  assert.equal(store.getCard('AL-3').priority, 'urgent');
  assertToolError(
    await callTool(base, 'create_card', { project: 'AL', title: 'Fourth', priority: 'P0' }),
    /Priority must be/,
  );
  text = assertToolSuccess(await callTool(base, 'get_board', { project: 'AL' }), 'get_board');
  assert.match(text, /- AL-1 First\n- AL-2 Second\n- AL-3 Third \[urgent\]/);

  const needs = { card: 'AL-2', kind: 'needs', other: 'AL-1' };
  text = assertToolSuccess(await callTool(base, 'link_cards', { ...needs, card: 'al-2' }), 'link_cards');
  assert.equal(text, 'AL-2 now needs AL-1.');
  assertToolError(
    await callTool(base, 'link_cards', { card: 'AL-1', kind: 'needs', other: 'AL-2' }),
    /wait for each other/,
  );
  text = assertToolSuccess(await callTool(base, 'get_card', { card: 'AL-2' }), 'get_card');
  assert.match(text, /\nWaiting on: AL-1\n/);
  store.moveCard('AL-1', { column_id: board.columns[2].id });
  text = assertToolSuccess(await callTool(base, 'get_card', { card: 'AL-2' }), 'get_card done');
  assert.equal(text.includes('Waiting on'), false);
  assert.match(text, /\nNeeds: AL-1\n/);

  assertToolError(
    await callTool(base, 'unlink_cards', { card: 'AL-1', kind: 'needs', other: 'AL-2' }),
    /not linked that way/,
  );
  text = assertToolSuccess(await callTool(base, 'unlink_cards', needs), 'unlink needs');
  assert.equal(text, 'AL-2 no longer needs AL-1.');
  assert.deepEqual(store.getCard('AL-2').links, []);
  text = assertToolSuccess(
    await callTool(base, 'link_cards', { card: 'AL-2', kind: 'goes_with', other: 'AL-1' }),
    'link goes_with',
  );
  assert.equal(text, 'AL-2 now goes with AL-1.');
  text = assertToolSuccess(
    await callTool(base, 'unlink_cards', { card: 'AL-2', kind: 'goes_with', other: 'AL-1' }),
    'unlink goes_with',
  );
  assert.equal(text, 'AL-2 no longer goes with AL-1.');
  assertToolError(
    await callTool(base, 'link_cards', { ...needs, kind: 'blocks' }),
    /needs or goes_with/,
  );
});

test('post_callout posts notes and decisions and lists open decisions oldest first', async (t) => {
  const { base, store } = await startHttp(t);
  const board = store.createProject({ name: 'Callouts', key: 'CO' });
  store.createCard(board.columns[0].id, { title: 'Card' });

  let text = assertToolSuccess(
    await callTool(base, 'post_callout', { agent: 't9', kind: 'note', title: 'Just a note' }),
    'post_callout note',
  );
  assert.equal(text, 'Posted note #1.');
  assert.equal(store.getCallout(1).title, 'Just a note');
  assert.equal(store.getCallout(1).card, null);
  assert.equal(store.getCallout(1).body, '');

  text = assertToolSuccess(
    await callTool(base, 'post_callout', {
      agent: 't9',
      kind: 'decision',
      title: 'First decision',
      body: 'Details here',
      card: 'co-1',
    }),
    'post_callout decision with card',
  );
  assert.equal(text, 'Posted decision #2.\n\nYour open decisions:\n- #2 First decision');
  assert.equal(store.getCallout(2).body, 'Details here');
  assert.equal(store.getCallout(2).card, 'CO-1');

  // Another agent's decision is not listed, and a closed one drops out.
  assertToolSuccess(
    await callTool(base, 'post_callout', { agent: 't4', kind: 'decision', title: 'Other agent' }),
    'post_callout other agent',
  );
  const closed = store.addCallout({ kind: 'decision', agent: 't9', title: 'Closed decision' });
  store.updateCallout(closed.id, { closed: true });
  const more = [];
  for (const title of ['Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh']) {
    more.push(store.addCallout({ kind: 'decision', agent: 't9', title }));
  }

  text = assertToolSuccess(
    await callTool(base, 'post_callout', { agent: 't9', kind: 'note', title: 'Progress' }),
    'post_callout note with open decisions',
  );
  assert.equal(
    text,
    [
      'Posted note #11.',
      '',
      'Your open decisions:',
      '- #2 First decision',
      `- #${more[0].id} Second`,
      `- #${more[1].id} Third`,
      `- #${more[2].id} Fourth`,
      `- #${more[3].id} Fifth`,
      'and 2 more',
    ].join('\n'),
  );

  assertToolError(
    await callTool(base, 'post_callout', { agent: 't9', kind: 'note', title: '' }),
    /Callout title/,
  );
  assertToolError(
    await callTool(base, 'post_callout', { agent: 't9', kind: 'alert', title: 'Bad kind' }),
    /Callout kind must be note or decision/,
  );
  assertToolError(
    await callTool(base, 'post_callout', { agent: 't9', kind: 'note', title: 'X', card: 'CO-99' }),
    /was not found/,
  );
  assertToolError(
    await callTool(base, 'post_callout', { agent: 't9', kind: 'note', title: 'X', extra: true }),
    /Unknown argument "extra"/,
  );

  // Callouts never show up in card, board or start_card text.
  text = assertToolSuccess(await callTool(base, 'get_card', { card: 'CO-1' }), 'get_card');
  assert.equal(text.includes('First decision'), false);
  assert.equal(text.includes('Your open decisions'), false);
  text = assertToolSuccess(await callTool(base, 'get_board', { project: 'CO' }), 'get_board');
  assert.equal(text.includes('First decision'), false);
  text = assertToolSuccess(
    await callTool(base, 'start_card', { card: 'CO-1', agent: 't9', note: 'Starting.' }),
    'start_card',
  );
  assert.equal(text.includes('First decision'), false);
  assert.ok(
    text.endsWith(
      '\n\nPost a callout with post_callout when the user needs to know or decide something while you carry on.',
    ),
  );
});

test('post_callout accepts decision options and keeps its reply', async (t) => {
  const { base, store } = await startHttp(t);

  let text = assertToolSuccess(
    await callTool(base, 'post_callout', {
      agent: 't9',
      kind: 'decision',
      title: 'Keep it?',
      body: 'Details',
      options: ['  Keep  ', 'Drop'],
    }),
    'post_callout with options',
  );
  assert.equal(text, 'Posted decision #1.\n\nYour open decisions:\n- #1 Keep it?');
  assert.deepEqual(store.getCallout(1).options, ['Keep', 'Drop']);
  assert.equal(store.getCallout(1).body, 'Details');

  text = assertToolSuccess(
    await callTool(base, 'post_callout', { agent: 't9', kind: 'decision', title: 'No choices' }),
    'post_callout without options',
  );
  assert.equal(text, 'Posted decision #2.\n\nYour open decisions:\n- #1 Keep it?\n- #2 No choices');
  assert.equal(store.getCallout(2).options, null);

  assertToolError(
    await callTool(base, 'post_callout', {
      agent: 't9',
      kind: 'note',
      title: 'Note',
      options: ['A', 'B'],
    }),
    /options/,
  );
  assertToolError(
    await callTool(base, 'post_callout', {
      agent: 't9',
      kind: 'decision',
      title: 'Too few',
      options: ['Only one'],
    }),
    /2 to 6/,
  );
  assertToolError(
    await callTool(base, 'post_callout', {
      agent: 't9',
      kind: 'decision',
      title: 'Wrong type',
      options: 'A, B',
    }),
    /wrong type/,
  );
});

test('post_callout accepts multiple on a decision with options', async (t) => {
  const { base, store } = await startHttp(t);

  const text = assertToolSuccess(
    await callTool(base, 'post_callout', {
      agent: 't9',
      kind: 'decision',
      title: 'Pick some',
      options: ['A', 'B', 'C'],
      multiple: true,
    }),
    'post_callout with multiple',
  );
  assert.equal(text, 'Posted decision #1.\n\nYour open decisions:\n- #1 Pick some');
  assert.equal(store.getCallout(1).multiple, true);

  assertToolSuccess(
    await callTool(base, 'post_callout', {
      agent: 't9',
      kind: 'decision',
      title: 'Pick one',
      options: ['A', 'B'],
    }),
    'post_callout without multiple',
  );
  assert.equal(store.getCallout(2).multiple, false);

  assertToolError(
    await callTool(base, 'post_callout', { agent: 't9', kind: 'note', title: 'Note', multiple: true }),
    /note cannot allow multiple/,
  );
  assertToolError(
    await callTool(base, 'post_callout', {
      agent: 't9',
      kind: 'decision',
      title: 'Bare',
      multiple: true,
    }),
    /only when it has options/,
  );
  assertToolError(
    await callTool(base, 'post_callout', {
      agent: 't9',
      kind: 'decision',
      title: 'Wrong type',
      options: ['A', 'B'],
      multiple: 'yes',
    }),
    /wrong type/,
  );
});

test('close_callout closes decisions, refuses notes and accepts an already closed decision', async (t) => {
  const { base, store } = await startHttp(t);

  const note = store.addCallout({ kind: 'note', agent: 't9', title: 'A note' });
  assertToolError(
    await callTool(base, 'close_callout', { callout: note.id }),
    new RegExp(`^Callout ${note.id} is a note\\. Only decisions are closed\\.$`),
  );
  assert.equal(store.getCallout(note.id).closed_at, null);

  const decision = store.addCallout({ kind: 'decision', agent: 't9', title: 'A decision' });
  let text = assertToolSuccess(
    await callTool(base, 'close_callout', { callout: decision.id }),
    'close_callout',
  );
  assert.equal(text, `Closed #${decision.id}.`);
  assert.notEqual(store.getCallout(decision.id).closed_at, null);
  const closedAt = store.getCallout(decision.id).closed_at;

  text = assertToolSuccess(
    await callTool(base, 'close_callout', { callout: decision.id }),
    'close_callout already closed',
  );
  assert.equal(text, `#${decision.id} is already closed.`);
  assert.equal(store.getCallout(decision.id).closed_at, closedAt);

  assertToolError(
    await callTool(base, 'close_callout', { callout: 999 }),
    /Callout 999 was not found/,
  );
  assertToolError(
    await callTool(base, 'close_callout', { callout: String(decision.id) }),
    /wrong type/,
  );
});

test('feature tools, features on new cards, and board and card text', async (t) => {
  const { base, store } = await startHttp(t);
  store.createProject({ name: 'Mission Control' });
  assert.match(INSTRUCTIONS, /When you make a features\/<slug>\/ folder, record it with create_feature and give its cards that slug\.$/);

  let text = assertToolSuccess(
    await callTool(base, 'create_feature', { project: 'mc', slug: 'phone-backgrounds', title: 'Phone backgrounds' }),
    'create_feature',
  );
  assert.equal(text, 'Created feature phone-backgrounds in MC.');
  assertToolSuccess(
    await callTool(base, 'create_feature', { project: 'MC', slug: 'feature-records', title: 'Feature records' }),
    'create_feature 2',
  );
  assertToolSuccess(await callTool(base, 'create_feature', { project: 'MC', slug: 'empty', title: 'Empty one' }), 'create_feature 3');
  assertToolError(
    await callTool(base, 'create_feature', { project: 'MC', slug: 'phone-backgrounds', title: 'Again' }),
    /^Feature phone-backgrounds already exists in project MC\.$/,
  );
  assertToolError(await callTool(base, 'create_feature', { project: 'MC', slug: 'Bad', title: 'X' }), /kebab-case/);

  text = assertToolSuccess(
    await callTool(base, 'create_card', { project: 'MC', title: 'Backgrounds', features: ['phone-backgrounds'] }),
    'create_card with features',
  );
  assert.equal(text, 'Created MC-1 in To do.');
  assert.deepEqual(store.getCard('MC-1').features, ['phone-backgrounds']);
  // A bad slug creates nothing.
  assertToolError(
    await callTool(base, 'create_card', { project: 'MC', title: 'Nope', features: ['missing'] }),
    /^Feature missing was not found in project MC\. Create it with create_feature first\.$/,
  );
  assert.equal(store.getBoard('MC').columns[0].cards.length, 1);

  assertToolError(
    await callTool(base, 'create_cards', {
      project: 'MC',
      cards: [{ title: 'Fine' }, { title: 'Bad', features: ['missing'] }],
    }),
    /^Feature missing was not found/,
  );
  assert.equal(store.getBoard('MC').columns[0].cards.length, 1);
  text = assertToolSuccess(
    await callTool(base, 'create_cards', {
      project: 'MC',
      cards: [
        { title: 'Records', features: ['feature-records'] },
        { title: 'Both', features: ['feature-records', 'phone-backgrounds'], column: 'in progress', priority: 'high' },
      ],
    }),
    'create_cards with features',
  );
  assert.equal(text, '- MC-2 Records (To do)\n- MC-3 Both (In progress)');
  assert.deepEqual(store.getCard('MC-3').features, ['feature-records', 'phone-backgrounds']);

  text = assertToolSuccess(
    await callTool(base, 'set_card_features', { card: 'mc-2', features: ['phone-backgrounds', 'feature-records'] }),
    'set_card_features',
  );
  assert.equal(text, 'MC-2 is in feature-records, phone-backgrounds.');
  text = assertToolSuccess(await callTool(base, 'set_card_features', { card: 'MC-2', features: ['feature-records'] }), 'set again');
  assert.equal(text, 'MC-2 is in feature-records.');
  assertToolError(await callTool(base, 'set_card_features', { card: 'MC-2', features: 'feature-records' }), /wrong type/);
  store.updateCard('MC-3', { agent: 't9' });

  text = assertToolSuccess(await callTool(base, 'get_board', { project: 'MC' }), 'get_board');
  assert.equal(
    text,
    [
      '# MC Mission Control',
      '',
      '## Features (3)',
      '- empty Empty one (no cards yet)',
      '- feature-records Feature records (active, 2 open)',
      '- phone-backgrounds Phone backgrounds (active, 2 open)',
      '',
      '## To do (2)',
      '- MC-1 Backgrounds (features: phone-backgrounds)',
      '- MC-2 Records (features: feature-records)',
      '',
      '## In progress (1)',
      '- MC-3 Both [high] @t9 (features: feature-records, phone-backgrounds)',
      '',
      '## Done (0, done column, not shown)',
    ].join('\n'),
  );
  text = assertToolSuccess(await callTool(base, 'get_card', { card: 'MC-3' }), 'get_card');
  assert.deepEqual(text.split('\n').slice(3, 7), [
    'Priority: high',
    'Agent: t9',
    'Features: feature-records, phone-backgrounds',
    'rev: 1',
  ]);

  text = assertToolSuccess(await callTool(base, 'archive_feature', { project: 'MC', slug: 'empty' }), 'archive_feature');
  assert.equal(text, 'Archived feature empty.');
  text = assertToolSuccess(await callTool(base, 'archive_feature', { project: 'MC', slug: 'empty' }), 'archive again');
  assert.equal(text, 'Feature empty is already archived.');
  assertToolError(
    await callTool(base, 'archive_feature', { project: 'MC', slug: 'missing' }),
    /^Feature missing was not found in project MC\.$/,
  );
  text = assertToolSuccess(await callTool(base, 'get_board', { project: 'MC' }), 'get_board after archive');
  assert.match(text, /## Features \(2\)\n- feature-records/);
  assert.equal(text.includes('empty'), false);
  assertToolError(
    await callTool(base, 'set_card_features', { card: 'MC-1', features: ['empty'] }),
    /^Feature empty in project MC is archived\. Ask the user to restore it before adding cards to it\.$/,
  );
  assertToolError(
    await callTool(base, 'create_feature', { project: 'MC', slug: 'empty', title: 'Again' }),
    /but is archived\. Ask the user to restore it/,
  );

  text = assertToolSuccess(await callTool(base, 'set_card_features', { card: 'MC-1', features: [] }), 'clear');
  assert.equal(text, 'MC-1 is in no features.');
  text = assertToolSuccess(await callTool(base, 'get_card', { card: 'MC-1' }), 'get_card no features');
  assert.equal(text.includes('Features:'), false);
});

test('finish_card prompts a close-out only when the last open card of a feature is finished', async (t) => {
  const { base, store } = await startHttp(t);
  const board = store.createProject({ name: 'Mission Control' });
  for (const slug of ['alpha', 'beta']) store.createFeature('MC', { slug, title: slug });
  const todo = board.columns[0].id;
  const one = store.createCard(todo, { title: 'One' }).id;
  const two = store.createCard(todo, { title: 'Two' }).id;
  const three = store.createCard(todo, { title: 'Three' }).id;
  store.updateCard(one, { features: ['alpha', 'beta'] });
  store.updateCard(two, { features: ['alpha'] });
  store.updateCard(three, { features: ['beta'] });
  const line = (slug) =>
    `That was the last open card of ${slug}. Propose a close-out of features/${slug}/ to the user, and archive the feature with archive_feature when it's done.`;

  // Other cards of both features are still open.
  let text = assertToolSuccess(
    await callTool(base, 'finish_card', { card: one, agent: 't9', note: 'Done' }),
    'finish one',
  );
  assert.equal(text, 'Finished MC-1: note added, moved to Done.');

  // Moving to a column that isn't done adds nothing, even for the last card.
  text = assertToolSuccess(
    await callTool(base, 'finish_card', { card: two, agent: 't9', note: 'Parked', column: 'In progress' }),
    'finish to in progress',
  );
  assert.equal(text, 'Finished MC-2: note added, moved to In progress.');

  text = assertToolSuccess(await callTool(base, 'finish_card', { card: two, agent: 't9', note: 'Done' }), 'finish two');
  assert.equal(text, `Finished MC-2: note added, moved to Done.\n\n${line('alpha')}`);

  // A card that is the last open card of two features gets one line each.
  store.updateCard(three, { features: ['alpha', 'beta'] });
  store.moveCard(one, { column_id: todo });
  store.updateCard(one, { features: [] });
  store.moveCard(two, { column_id: todo });
  store.updateCard(two, { features: [] });
  store.updateCard(three, { agent: 't9' });
  text = assertToolSuccess(await callTool(base, 'finish_card', { card: three, agent: 't9', note: 'Done' }), 'finish three');
  assert.equal(text, `Finished MC-3: note added, moved to Done, released.\n\n${line('alpha')}\n${line('beta')}`);
});

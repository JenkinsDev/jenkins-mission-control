import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openStore } from '../src/store.mjs';
import { KanbanError } from '../src/errors.mjs';

function expectCode(fn, code) {
  assert.throws(fn, (err) => err instanceof KanbanError && err.code === code);
}

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mc-kanban-store-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function columnById(board, id) {
  const column = board.columns.find((item) => item.id === id);
  assert.ok(column, `column ${id} should exist`);
  return column;
}

function assertDense(column) {
  assert.deepEqual(
    column.cards.map((card) => card.position),
    column.cards.map((_, index) => index),
    `positions in column ${column.id} should be dense`,
  );
}

function assertColumnsDense(board) {
  assert.deepEqual(
    board.columns.map((column) => column.position),
    board.columns.map((_, index) => index),
    'column positions should be dense',
  );
}

test('key derivation, collisions and card numbering', () => {
  const store = openStore(':memory:');
  try {
    const first = store.createProject({ name: 'Mission Control', folder: '/tmp/mc' });
    assert.equal(first.project.id, 'MC');
    assert.equal(first.project.name, 'Mission Control');
    assert.equal(first.project.folder, '/tmp/mc');
    assert.equal(first.project.archived, false);
    assert.equal(first.rev, 1);
    assert.deepEqual(
      first.columns.map((column) => [column.name, column.position]),
      [
        ['To do', 0],
        ['In progress', 1],
        ['Done', 2],
      ],
    );

    assert.equal(store.createProject({ name: 'Mission Control' }).project.id, 'MC2');
    assert.equal(store.createProject({ name: 'Mission Control' }).project.id, 'MC3');
    assert.equal(store.createProject({ name: 'Mission' }).project.id, 'MI');
    assert.equal(store.createProject({ name: 'Other', key: 'ZZ' }).project.id, 'ZZ');
    expectCode(() => store.createProject({ name: 'Duplicate', key: 'ZZ' }), 'conflict');

    const noLetters = store.createProject({ name: '123' });
    assert.match(noLetters.project.id, /^[A-Z][A-Z0-9]{1,5}$/);
    assert.ok(noLetters.project.id.startsWith('P'));
    const noLetters2 = store.createProject({ name: '456' });
    assert.notEqual(noLetters2.project.id, noLetters.project.id);

    expectCode(() => store.createProject({ name: 'Bad', key: 'a' }), 'invalid');
    expectCode(() => store.createProject({ name: 'Bad', key: '1AB' }), 'invalid');
    expectCode(() => store.createProject({ name: 'Bad', key: 'abcdef' }), 'invalid');
    expectCode(() => store.createProject({ name: 'Bad', key: 'ABCDEFG' }), 'invalid');

    const todo = first.columns[0].id;
    const card1 = store.createCard(todo, { title: 'One' });
    assert.equal(card1.id, 'MC-1');
    const card2 = store.createCard(todo, { title: 'Two' });
    assert.equal(card2.id, 'MC-2');
    assert.equal(store.getCard('mc-2').id, 'MC-2');
    assert.equal(store.getBoard('mc').project.id, 'MC');

    store.deleteCard(card1.id);
    assert.equal(store.createCard(todo, { title: 'Three' }).id, 'MC-3');
    store.deleteCard(card2.id);
    store.deleteCard('MC-3');
    assert.equal(store.createCard(todo, { title: 'Four' }).id, 'MC-4');
    expectCode(() => store.getCard('MC-1'), 'not_found');
  } finally {
    store.close();
  }
});

test('positions stay dense through inserts, moves, archive, unarchive and delete', () => {
  const store = openStore(':memory:');
  try {
    const board = store.createProject({ name: 'Positions' });
    const projectId = board.project.id;
    const colA = board.columns[0].id;
    const colB = board.columns[1].id;

    const a = store.createCard(colA, { title: 'A' });
    const b = store.createCard(colA, { title: 'B' });
    const c = store.createCard(colA, { title: 'C' });
    assert.deepEqual([a.position, b.position, c.position], [0, 1, 2]);

    const inserted = store.createCard(colA, { title: 'Inserted', position: 1 });
    assert.equal(inserted.position, 1);
    let current = store.getBoard(projectId);
    assert.deepEqual(
      columnById(current, colA).cards.map((card) => card.title),
      ['A', 'Inserted', 'B', 'C'],
    );
    assertDense(columnById(current, colA));

    const atEnd = store.createCard(colA, { title: 'End', position: 99 });
    assert.equal(atEnd.position, 4);
    expectCode(() => store.createCard(colA, { title: 'Bad', position: -1 }), 'invalid');
    expectCode(() => store.createCard(colA, { title: 'Bad', position: '1' }), 'invalid');

    // Move within one column in both directions.
    store.moveCard(c.id, { column_id: colA, position: 0 });
    current = store.getBoard(projectId);
    assert.deepEqual(
      columnById(current, colA).cards.map((card) => card.title),
      ['C', 'A', 'Inserted', 'B', 'End'],
    );
    assertDense(columnById(current, colA));

    store.moveCard(c.id, { column_id: colA, position: 4 });
    current = store.getBoard(projectId);
    assert.deepEqual(
      columnById(current, colA).cards.map((card) => card.title),
      ['A', 'Inserted', 'B', 'End', 'C'],
    );
    assertDense(columnById(current, colA));

    // Move between columns, including a position past the end.
    store.moveCard(b.id, { column_id: colB, position: 0 });
    const d = store.createCard(colB, { title: 'D' });
    store.moveCard(a.id, { column_id: colB, position: 99 });
    current = store.getBoard(projectId);
    assert.deepEqual(
      columnById(current, colB).cards.map((card) => card.title),
      ['B', 'D', 'A'],
    );
    assertDense(columnById(current, colA));
    assertDense(columnById(current, colB));
    assert.ok(d.position >= 0);

    // Archive removes the card from the order and clears agent.
    store.updateCard(b.id, { agent: 'term-1' });
    const archived = store.updateCard(b.id, { archived: true });
    assert.equal(archived.archived, true);
    assert.equal(archived.agent, null);
    current = store.getBoard(projectId);
    assert.deepEqual(
      columnById(current, colB).cards.map((card) => card.title),
      ['D', 'A'],
    );
    assertDense(columnById(current, colB));
    assert.equal(columnById(current, colB).cards.some((card) => card.id === b.id), false);

    const withArchived = store.getBoard(projectId, { archived: true });
    assert.deepEqual(withArchived.archived.map((card) => card.id), [b.id]);
    const archivedSummary = withArchived.archived[0];
    assert.equal(archivedSummary.archived, true);
    assert.equal(archivedSummary.column_id, colB);

    // Unarchive puts the card at the end of its column.
    store.updateCard(b.id, { archived: false });
    current = store.getBoard(projectId);
    assert.deepEqual(
      columnById(current, colB).cards.map((card) => card.title),
      ['D', 'A', 'B'],
    );
    assertDense(columnById(current, colB));

    // Delete keeps the remaining cards dense.
    store.deleteCard(a.id);
    current = store.getBoard(projectId);
    assertDense(columnById(current, colB));

    // Columns reorder densely.
    store.updateColumn(colA, { position: 2 });
    current = store.getBoard(projectId);
    assertColumnsDense(current);
    assert.equal(current.columns[2].id, colA);
    store.updateColumn(colA, { position: 0 });
    current = store.getBoard(projectId);
    assertColumnsDense(current);
    assert.equal(current.columns[0].id, colA);
  } finally {
    store.close();
  }
});

test('a card cannot move to another project column', () => {
  const store = openStore(':memory:');
  try {
    const one = store.createProject({ name: 'One' });
    const two = store.createProject({ name: 'Two' });
    const card = store.createCard(one.columns[0].id, { title: 'Card' });
    expectCode(
      () => store.moveCard(card.id, { column_id: two.columns[0].id }),
      'invalid',
    );
    expectCode(() => store.moveCard(card.id, { column_id: 99999 }), 'not_found');
  } finally {
    store.close();
  }
});

test('deleting columns with and without move_to, and the last column', () => {
  const store = openStore(':memory:');
  try {
    const board = store.createProject({ name: 'Columns' });
    const projectId = board.project.id;
    const [todo, doing, done] = board.columns.map((column) => column.id);
    const a = store.createCard(todo, { title: 'A' });
    const b = store.createCard(todo, { title: 'B' });
    const archived = store.createCard(todo, { title: 'Archived' });
    store.updateCard(archived.id, { archived: true });
    store.createCard(doing, { title: 'D1' });
    store.createCard(doing, { title: 'D2' });

    // Without move_to a column holding cards, archived ones included, is a conflict.
    expectCode(() => store.deleteColumn(todo), 'conflict');
    // With move_to cards go to the end of the target in old order.
    store.deleteColumn(todo, { moveTo: doing });
    const after = store.getBoard(projectId, { archived: true });
    assert.deepEqual(after.columns.map((column) => column.position), [0, 1]);
    const doingColumn = columnById(after, doing);
    assert.deepEqual(
      doingColumn.cards.map((card) => card.title),
      ['D1', 'D2', 'A', 'B'],
    );
    assertDense(doingColumn);
    assert.equal(after.archived.length, 1);
    assert.equal(after.archived[0].id, archived.id);
    assert.equal(after.archived[0].column_id, doing);

    // Empty column without move_to deletes fine.
    const empty = store.createColumn(projectId, { name: 'Empty' });
    store.deleteColumn(empty.id);
    const afterEmpty = store.getBoard(projectId);
    assert.deepEqual(afterEmpty.columns.map((column) => column.position), [0, 1]);

    // Other project target is refused.
    store.createCard(done, { title: 'In done' });
    const other = store.createProject({ name: 'Other' });
    expectCode(() => store.deleteColumn(done, { moveTo: other.columns[0].id }), 'invalid');
    // Missing target is not_found.
    expectCode(() => store.deleteColumn(done, { moveTo: 99999 }), 'not_found');

    // A project's last column can't be deleted.
    store.deleteColumn(done, { moveTo: doing });
    const last = store.getBoard(projectId).columns[0];
    expectCode(() => store.deleteColumn(last.id), 'conflict');
  } finally {
    store.close();
  }
});

test('card edit rev rules and no-op patches', () => {
  const store = openStore(':memory:');
  try {
    const board = store.createProject({ name: 'Revs' });
    const projectId = board.project.id;
    const card = store.createCard(board.columns[0].id, { title: 'Title' });
    assert.equal(card.rev, 1);
    const rev0 = store.getRev();

    expectCode(() => store.updateCard(card.id, {}), 'invalid');
    expectCode(() => store.updateCard(card.id, { title: 'No rev' }), 'invalid');
    expectCode(() => store.updateCard(card.id, { description: 'No rev' }), 'invalid');
    expectCode(() => store.updateCard(card.id, { title: 'Stale', rev: 99 }), 'conflict');

    const titled = store.updateCard(card.id, { title: 'New title', rev: 1 });
    assert.equal(titled.rev, 2);
    assert.equal(store.getRev(), rev0 + 1);

    const described = store.updateCard(card.id, { description: 'Some text', rev: 2 });
    assert.equal(described.rev, 3);
    assert.equal(described.has_description, true);
    expectCode(() => store.updateCard(card.id, { title: 'Stale', rev: 2 }), 'conflict');

    const both = store.updateCard(card.id, {
      title: 'Both',
      description: 'Both text',
      rev: 3,
    });
    assert.equal(both.rev, 4);
    assert.equal(store.getRev(), rev0 + 3);

    // A no-op patch with a valid rev changes nothing and bumps nothing.
    const beforeNoop = store.getRev();
    const noop = store.updateCard(card.id, { title: 'Both', rev: 4 });
    assert.equal(noop.rev, 4);
    assert.equal(noop.updated_at, both.updated_at);
    assert.equal(store.getRev(), beforeNoop);

    // agent and archived need no rev and don't bump the card rev.
    const claimed = store.updateCard(card.id, { agent: 'term-9' });
    assert.equal(claimed.agent, 'term-9');
    assert.equal(claimed.rev, 4);
    const afterClaim = store.getRev();
    const sameAgent = store.updateCard(card.id, { agent: 'term-9' });
    assert.equal(sameAgent.agent, 'term-9');
    assert.equal(store.getRev(), afterClaim);

    const archived = store.updateCard(card.id, { archived: true });
    assert.equal(archived.archived, true);
    assert.equal(archived.rev, 4);
    const unarchived = store.updateCard(card.id, { archived: false });
    assert.equal(unarchived.archived, false);
    assert.equal(unarchived.rev, 4);

    // Empty patch rejected for projects and columns too.
    expectCode(() => store.updateProject(projectId, {}), 'invalid');
    expectCode(() => store.updateColumn(board.columns[0].id, {}), 'invalid');
  } finally {
    store.close();
  }
});

test('an archived project refuses mutations until unarchived', () => {
  const store = openStore(':memory:');
  try {
    const board = store.createProject({ name: 'Archived' });
    const projectId = board.project.id;
    const columnId = board.columns[0].id;
    const card = store.createCard(columnId, { title: 'Card' });
    const note = store.addNote(card.id, { author: 'me', body: 'note' });

    const archived = store.updateProject(projectId, { archived: true });
    assert.equal(archived.archived, true);
    assert.deepEqual(store.listProjects().projects, []);
    const listed = store.listProjects({ archived: true }).projects;
    assert.equal(listed.length, 1);
    assert.equal(listed[0].archived, true);
    assert.equal(listed[0].cards, 1);
    assert.equal(store.getBoard(projectId).project.archived, true);

    expectCode(() => store.updateProject(projectId, { name: 'Nope' }), 'conflict');
    expectCode(() => store.createColumn(projectId, { name: 'New' }), 'conflict');
    expectCode(() => store.updateColumn(columnId, { name: 'New' }), 'conflict');
    expectCode(() => store.deleteColumn(columnId), 'conflict');
    expectCode(() => store.createCard(columnId, { title: 'Nope' }), 'conflict');
    expectCode(() => store.updateCard(card.id, { agent: 'term' }), 'conflict');
    expectCode(() => store.moveCard(card.id, { column_id: board.columns[1].id }), 'conflict');
    expectCode(() => store.addNote(card.id, { author: 'me', body: 'nope' }), 'conflict');
    expectCode(() => store.updateNote(note.id, { body: 'nope' }), 'conflict');
    expectCode(() => store.deleteNote(note.id), 'conflict');
    expectCode(() => store.deleteCard(card.id), 'conflict');

    store.updateProject(projectId, { archived: false });
    const unarchived = store.getBoard(projectId);
    assert.equal(unarchived.project.archived, false);
    store.createCard(columnId, { title: 'Works again' });
    assert.ok(store.listProjects().projects.length === 1);

    store.updateProject(projectId, { archived: true });
    store.deleteProject(projectId);
    assert.deepEqual(store.listProjects({ archived: true }).projects, []);
  } finally {
    store.close();
  }
});

test('limits at the limit and one past, trimming, types and unknown fields', () => {
  const store = openStore(':memory:');
  try {
    const name80 = 'P'.repeat(80);
    const project = store.createProject({ name: `  ${name80}  ` });
    assert.equal(project.project.name, name80);
    expectCode(() => store.createProject({ name: 'P'.repeat(81) }), 'invalid');
    expectCode(() => store.createProject({ name: '' }), 'invalid');
    expectCode(() => store.createProject({ name: 'a\nb' }), 'invalid');
    expectCode(() => store.createProject({ name: 123 }), 'invalid');
    expectCode(() => store.createProject({ name: 'Ok', extra: true }), 'invalid');

    const id = project.project.id;
    const col = project.columns[0].id;
    const col80 = store.createColumn(id, { name: 'C'.repeat(80) });
    assert.equal(col80.name, 'C'.repeat(80));
    expectCode(() => store.createColumn(id, { name: 'C'.repeat(81) }), 'invalid');
    expectCode(() => store.createColumn(id, { name: 'a\rb' }), 'invalid');
    expectCode(() => store.createColumn(id, { name: 'to DO' }), 'conflict');

    // Folder rules.
    assert.equal(store.updateProject(id, { folder: null }).folder, null);
    assert.equal(store.updateProject(id, { folder: '/' }).folder, '/');
    const folder1024 = '/' + 'a'.repeat(1023);
    assert.equal(store.updateProject(id, { folder: `  ${folder1024}  ` }).folder, folder1024);
    expectCode(() => store.updateProject(id, { folder: '/' + 'a'.repeat(1024) }), 'invalid');
    expectCode(() => store.updateProject(id, { folder: 'relative/path' }), 'invalid');
    expectCode(() => store.updateProject(id, { folder: 42 }), 'invalid');
    expectCode(() => store.updateProject(id, { archived: 'yes' }), 'invalid');

    // Card title and description rules.
    const title200 = 'T'.repeat(200);
    const card = store.createCard(col, { title: ` ${title200} ` });
    assert.equal(card.title, title200);
    expectCode(() => store.createCard(col, { title: 'T'.repeat(201) }), 'invalid');
    expectCode(() => store.createCard(col, { title: 'a\nb' }), 'invalid');
    expectCode(() => store.createCard(col, { title: '' }), 'invalid');
    expectCode(() => store.createCard(col, { title: 'Ok', extra: 1 }), 'invalid');
    expectCode(() => store.createCard(col, { title: 'Ok', description: 5 }), 'invalid');
    expectCode(() => store.createCard(col, { title: 'Ok', position: -1 }), 'invalid');

    const desc20000 = 'D'.repeat(20000);
    const described = store.updateCard(card.id, {
      description: `${desc20000}   `,
      rev: card.rev,
    });
    assert.equal(described.description, desc20000);
    assert.equal(described.has_description, true);
    expectCode(
      () => store.updateCard(card.id, { description: 'D'.repeat(20001), rev: described.rev }),
      'invalid',
    );
    const leading = store.updateCard(card.id, {
      description: '  keep leading  ',
      rev: described.rev,
    });
    assert.equal(leading.description, '  keep leading');

    // Note rules.
    const note = store.addNote(card.id, {
      author: `  ${'A'.repeat(64)}  `,
      body: `${'N'.repeat(20000)}  `,
    });
    assert.equal(note.author, 'A'.repeat(64));
    assert.equal(note.body, 'N'.repeat(20000));
    expectCode(() => store.addNote(card.id, { author: 'A'.repeat(65), body: 'ok' }), 'invalid');
    expectCode(() => store.addNote(card.id, { author: 'a\nb', body: 'ok' }), 'invalid');
    expectCode(() => store.addNote(card.id, { author: 'a', body: 'N'.repeat(20001) }), 'invalid');
    expectCode(() => store.addNote(card.id, { author: 'a', body: '   ' }), 'invalid');
    expectCode(() => store.addNote(card.id, { author: '', body: 'ok' }), 'invalid');
    expectCode(() => store.addNote(card.id, { author: 'a', body: 'ok', extra: 1 }), 'invalid');

    // Agent rules.
    const agent64 = 'a'.repeat(64);
    const claimed = store.updateCard(card.id, { agent: agent64 });
    assert.equal(claimed.agent, agent64);
    expectCode(() => store.updateCard(card.id, { agent: 'a'.repeat(65) }), 'invalid');
    expectCode(() => store.updateCard(card.id, { agent: 42 }), 'invalid');

    // 20 columns per project.
    const fresh = store.createProject({ name: 'Twenty' });
    for (let i = 3; i < 20; i += 1) {
      store.createColumn(fresh.project.id, { name: `Column ${i}` });
    }
    assert.equal(store.getBoard(fresh.project.id).columns.length, 20);
    expectCode(
      () => store.createColumn(fresh.project.id, { name: 'Column 20' }),
      'invalid',
    );
  } finally {
    store.close();
  }
});

test('reopening keeps data and bad or newer files are refused untouched', () => {
  const dir = tempDir(test);
  const dbPath = path.join(dir, 'kanban.db');

  let store = openStore(dbPath);
  const board = store.createProject({ name: 'Persistent', folder: '/tmp/p' });
  const card = store.createCard(board.columns[0].id, { title: 'Kept' });
  const note = store.addNote(card.id, { author: 'me', body: 'Remember this' });
  const finalRev = store.getRev();
  store.close();

  store = openStore(dbPath);
  const reopened = store.getBoard(board.project.id);
  assert.equal(reopened.project.name, 'Persistent');
  assert.equal(reopened.columns[0].cards[0].id, card.id);
  const keptCard = store.getCard(card.id);
  assert.equal(keptCard.notes[0].body, 'Remember this');
  assert.equal(keptCard.notes[0].id, note.id);
  assert.equal(store.getRev(), finalRev);
  store.close();

  // Higher schema version leaves the file bytes alone.
  const db = new DatabaseSync(dbPath);
  db.prepare("UPDATE meta SET value = '8' WHERE key = 'schema_version'").run();
  db.close();
  const beforeNewer = fs.readFileSync(dbPath);
  assert.throws(() => openStore(dbPath), /schema_version/);
  assert.deepEqual(fs.readFileSync(dbPath), beforeNewer);
  assert.ok(fs.existsSync(dbPath));

  // Garbage file is refused and left alone.
  const garbagePath = path.join(dir, 'garbage.db');
  const garbage = 'this is not a sqlite database';
  fs.writeFileSync(garbagePath, garbage);
  assert.throws(() => openStore(garbagePath), /Cannot use kanban database/);
  assert.equal(fs.readFileSync(garbagePath, 'utf8'), garbage);
});

function linkedProject(store, count) {
  const board = store.createProject({ name: 'Linked Cards' });
  const cards = [];
  for (let i = 0; i < count; i += 1) {
    cards.push(store.createCard(board.columns[0].id, { title: `Card ${i + 1}` }).id);
  }
  return { board, cards };
}

test('priority is set without a rev, clears, and refuses other values', () => {
  const store = openStore(':memory:');
  const { board, cards } = linkedProject(store, 1);
  assert.equal(store.getCard(cards[0]).priority, null);
  const set = store.updateCard(cards[0], { priority: 'urgent' });
  assert.equal(set.priority, 'urgent');
  assert.equal(set.rev, 1);
  assert.equal(store.getBoard(board.project.id).columns[0].cards[0].priority, 'urgent');
  const rev = store.getRev();
  store.updateCard(cards[0], { priority: 'urgent' });
  assert.equal(store.getRev(), rev);
  assert.equal(store.updateCard(cards[0], { title: 'New', rev: 1 }).priority, 'urgent');
  assert.equal(store.updateCard(cards[0], { priority: null }).priority, null);
  for (const bad of ['P0', 0, 'Urgent', '']) {
    expectCode(() => store.updateCard(cards[0], { priority: bad }), 'invalid');
  }
  store.close();
});

test('links: both kinds, repeats, loops, other projects and archived cards', () => {
  const store = openStore(':memory:');
  const { board, cards: [a, b, c, d] } = linkedProject(store, 4);
  const needs = (from, to) => store.addLink({ kind: 'needs', from, to });
  const together = (from, to) => store.addLink({ kind: 'with', from, to });

  const first = needs(b, a);
  assert.deepEqual(first, { id: first.id, kind: 'needs', from: b, to: a });
  needs(c, b);
  assert.deepEqual(store.getCard(b).links.map((link) => [link.from, link.to]), [[b, a], [c, b]]);
  assert.equal(store.getBoard(board.project.id).links.length, 2);

  expectCode(() => needs(b, a), 'conflict');
  expectCode(() => needs(a, b), 'conflict');
  expectCode(() => needs(a, c), 'conflict');
  expectCode(() => together(a, c), 'conflict');
  expectCode(() => needs(a, a), 'invalid');
  expectCode(() => store.addLink({ kind: 'blocks', from: a, to: b }), 'invalid');
  expectCode(() => needs(a, 'LC-99'), 'not_found');

  // d goes with a, so anything that waits on a can't be waited on by d.
  assert.deepEqual([together(d, a).from, store.getCard(d).links.length], [a, 1]);
  expectCode(() => together(a, d), 'conflict');
  expectCode(() => needs(d, c), 'conflict');
  expectCode(() => needs(d, a), 'conflict');

  const other = store.createProject({ name: 'Other Place' });
  const far = store.createCard(other.columns[0].id, { title: 'Far' }).id;
  expectCode(() => needs(far, a), 'invalid');

  const rev = store.getRev();
  store.removeLink(first.id);
  assert.equal(store.getRev(), rev + 1);
  expectCode(() => store.removeLink(first.id), 'not_found');

  store.deleteCard(c);
  assert.deepEqual(store.getBoard(board.project.id).links.map((link) => link.kind), ['with']);
  store.updateCard(b, { archived: true });
  expectCode(() => needs(b, a), 'conflict');
  store.updateProject(board.project.id, { archived: true });
  expectCode(() => store.removeLink(store.getCard(d).links[0].id), 'conflict');
  store.deleteProject(board.project.id);
  store.close();
});

test('done columns: set on new projects and changed by a patch', () => {
  const store = openStore(':memory:');
  const board = store.createProject({ name: 'Done Columns' });
  assert.deepEqual(board.columns.map((column) => column.done), [false, false, true]);
  assert.equal(store.updateColumn(board.columns[1].id, { done: true }).done, true);
  assert.equal(store.updateColumn(board.columns[1].id, { name: 'Shipped' }).done, true);
  expectCode(() => store.updateColumn(board.columns[1].id, { done: 1 }), 'invalid');
  assert.equal(store.createColumn(board.project.id, { name: 'Later' }).done, false);
  store.close();
});

test('a version 1 database is copied, then upgraded with its data', (t) => {
  const dir = tempDir(t);
  const dbPath = path.join(dir, 'kanban.db');
  const old = new DatabaseSync(dbPath);
  old.exec(`
    CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE projects (id TEXT PRIMARY KEY, name TEXT NOT NULL, folder TEXT,
      next_number INTEGER NOT NULL DEFAULT 1, archived_at INTEGER,
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
    CREATE TABLE columns (id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      name TEXT NOT NULL, position INTEGER NOT NULL);
    CREATE TABLE cards (id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      column_id INTEGER NOT NULL REFERENCES columns(id), position INTEGER NOT NULL,
      title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', agent TEXT,
      rev INTEGER NOT NULL DEFAULT 1, archived_at INTEGER,
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
    CREATE TABLE notes (id INTEGER PRIMARY KEY AUTOINCREMENT,
      card_id TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
      author TEXT NOT NULL, body TEXT NOT NULL, created_at INTEGER NOT NULL);
    INSERT INTO meta VALUES ('schema_version', '1'), ('rev', '7');
    INSERT INTO projects VALUES ('OL', 'Old', NULL, 3, NULL, 1, 1);
    INSERT INTO columns VALUES (1, 'OL', 'To do', 0), (2, 'OL', 'DONE', 1);
    INSERT INTO cards VALUES ('OL-1', 'OL', 1, 0, 'One', 'Text', NULL, 4, NULL, 1, 1),
      ('OL-2', 'OL', 2, 0, 'Two', '', NULL, 1, NULL, 1, 1);
    INSERT INTO notes VALUES (1, 'OL-1', 'you', 'Kept', 1);
  `);
  old.close();

  let store = openStore(dbPath);
  const board = store.getBoard('OL');
  assert.deepEqual(board.columns.map((column) => column.done), [false, true]);
  assert.equal(board.rev, 7);
  const card = store.getCard('OL-1');
  assert.deepEqual([card.priority, card.rev, card.notes[0].body, card.links], [null, 4, 'Kept', []]);
  store.addLink({ kind: 'needs', from: 'OL-2', to: 'OL-1' });
  store.close();

  const copies = fs.readdirSync(dir).filter((name) => name.startsWith('kanban.db.v1-'));
  assert.equal(copies.length, 1);
  const copy = new DatabaseSync(path.join(dir, copies[0]));
  assert.equal(copy.prepare("SELECT value FROM meta WHERE key = 'schema_version'").get().value, '1');
  assert.equal(copy.prepare('SELECT COUNT(*) AS n FROM cards').get().n, 2);
  copy.close();

  const check = new DatabaseSync(dbPath);
  assert.equal(check.prepare("SELECT value FROM meta WHERE key = 'schema_version'").get().value, '7');
  check.close();

  store = openStore(dbPath);
  assert.equal(store.getBoard('OL').links.length, 1);
  store.close();
  assert.equal(fs.readdirSync(dir).filter((name) => name.startsWith('kanban.db.v1-')).length, 1);
});

test('callouts: shapes, filters, pending and ordering', () => {
  const store = openStore(':memory:');
  try {
    const board = store.createProject({ name: 'Callouts', key: 'CO' });
    const card = store.createCard(board.columns[0].id, { title: 'Card' });
    const note = store.addCallout({ kind: 'note', agent: 't9', title: 'Heads up' });
    assert.deepEqual(note, {
      id: note.id,
      kind: 'note',
      agent: 't9',
      card: null,
      title: 'Heads up',
      body: '',
      created_at: note.created_at,
      read_at: null,
      closed_at: null,
      answer: null,
      options: null,
      multiple: false,
    });
    assert.deepEqual(store.getCallout(note.id), note);
    expectCode(() => store.getCallout(9999), 'not_found');
    expectCode(() => store.getCallout(0), 'not_found');

    const revBefore = store.getRev();
    const decision = store.addCallout({
      kind: 'decision',
      agent: 't4',
      title: 'Pick one',
      body: 'First or second',
      card: 'co-1',
    });
    assert.equal(decision.card, card.id);
    assert.equal(decision.body, 'First or second');
    assert.equal(store.getRev(), revBefore + 1);

    const attached = store.addCallout({
      kind: 'note',
      agent: 't9',
      title: 'Also on the card',
      card: card.id,
    });
    assert.deepEqual(store.getCard('co-1').callouts.map((item) => item.id), [
      decision.id,
      attached.id,
    ]);

    assert.deepEqual(store.listCallouts().map((item) => item.id), [
      attached.id,
      decision.id,
      note.id,
    ]);
    assert.deepEqual(store.listCallouts({ agent: 't9' }).map((item) => item.id), [
      attached.id,
      note.id,
    ]);
    assert.deepEqual(store.listCallouts({ card: 'co-1' }).map((item) => item.id), [
      attached.id,
      decision.id,
    ]);
    assert.deepEqual(store.listCallouts({ limit: 1 }).map((item) => item.id), [attached.id]);
    assert.deepEqual(store.listCallouts({ pending: true }).map((item) => item.id), [
      attached.id,
      decision.id,
      note.id,
    ]);

    store.updateCallout(note.id, { read: true });
    assert.deepEqual(store.listCallouts({ pending: true }).map((item) => item.id), [
      attached.id,
      decision.id,
    ]);
    store.updateCallout(note.id, { read: false });
    assert.deepEqual(store.listCallouts({ pending: true }).map((item) => item.id), [
      attached.id,
      decision.id,
      note.id,
    ]);
    store.updateCallout(decision.id, { closed: true });
    assert.deepEqual(store.listCallouts({ pending: true }).map((item) => item.id), [
      attached.id,
      note.id,
    ]);
    // A closed decision is not pending even when marked unread.
    store.updateCallout(decision.id, { read: false });
    assert.deepEqual(store.listCallouts({ pending: true }).map((item) => item.id), [
      attached.id,
      note.id,
    ]);

    expectCode(() => store.listCallouts({ limit: 0 }), 'invalid');
    expectCode(() => store.listCallouts({ limit: 501 }), 'invalid');
    expectCode(() => store.listCallouts({ limit: 1.5 }), 'invalid');
    expectCode(() => store.listCallouts({ limit: '5' }), 'invalid');
    expectCode(() => store.listCallouts({ pending: 'yes' }), 'invalid');
    expectCode(() => store.listCallouts({ agent: '' }), 'invalid');
    expectCode(() => store.listCallouts({ agent: 'a\nb' }), 'invalid');
    expectCode(() => store.listCallouts({ agent: 'a'.repeat(65) }), 'invalid');
    expectCode(() => store.listCallouts({ card: 42 }), 'invalid');
    expectCode(() => store.listCallouts({ card: 'CO-99' }), 'not_found');

    for (let i = 0; i < 101; i += 1) {
      store.addCallout({ kind: 'note', agent: 't1', title: `Bulk ${i}` });
    }
    assert.equal(store.listCallouts().length, 100);
  } finally {
    store.close();
  }
});

test('callout rules: closing, answering, read toggles and rev bumps', () => {
  const store = openStore(':memory:');
  try {
    const board = store.createProject({ name: 'Rules', key: 'RU' });
    const note = store.addCallout({ kind: 'note', agent: 't9', title: 'Note' });
    const firstDecision = store.addCallout({ kind: 'decision', agent: 't9', title: 'Decide' });
    const secondDecision = store.addCallout({ kind: 'decision', agent: 't9', title: 'Decide 2' });

    expectCode(() => store.updateCallout(note.id, {}), 'invalid');
    expectCode(() => store.updateCallout(note.id, { read: 'yes' }), 'invalid');
    expectCode(() => store.updateCallout(note.id, { extra: true }), 'invalid');
    expectCode(() => store.updateCallout(note.id, { closed: true }), 'invalid');
    expectCode(() => store.updateCallout(note.id, { answer: 'no' }), 'invalid');
    expectCode(() => store.updateCallout(9999, { read: true }), 'not_found');

    let rev = store.getRev();
    const read = store.updateCallout(note.id, { read: true });
    assert.equal(typeof read.read_at, 'number');
    assert.equal(store.getRev(), rev + 1);
    rev = store.getRev();
    assert.equal(store.updateCallout(note.id, { read: true }).read_at, read.read_at);
    assert.equal(store.getRev(), rev);
    const unread = store.updateCallout(note.id, { read: false });
    assert.equal(unread.read_at, null);
    assert.equal(store.getRev(), rev + 1);

    expectCode(() => store.updateCallout(firstDecision.id, { closed: false }), 'invalid');
    expectCode(() => store.updateCallout(firstDecision.id, { closed: 1 }), 'invalid');
    expectCode(() => store.updateCallout(firstDecision.id, { read: 1 }), 'invalid');
    expectCode(() => store.updateCallout(firstDecision.id, { answer: 5 }), 'invalid');

    rev = store.getRev();
    const answered = store.updateCallout(firstDecision.id, { answer: '  Yes  ' });
    assert.equal(answered.answer, '  Yes');
    assert.equal(typeof answered.closed_at, 'number');
    assert.equal(typeof answered.read_at, 'number');
    assert.equal(store.getRev(), rev + 1);

    expectCode(() => store.updateCallout(firstDecision.id, { answer: 'Again' }), 'conflict');
    expectCode(() => store.updateCallout(firstDecision.id, { closed: false }), 'invalid');
    rev = store.getRev();
    assert.equal(store.updateCallout(firstDecision.id, { closed: true }).closed_at, answered.closed_at);
    assert.equal(store.getRev(), rev);

    const closed = store.updateCallout(secondDecision.id, { closed: true });
    assert.equal(typeof closed.closed_at, 'number');
    assert.equal(typeof closed.read_at, 'number');
    assert.equal(closed.answer, null);
    expectCode(() => store.updateCallout(secondDecision.id, { answer: 'late' }), 'conflict');

    const reread = store.updateCallout(firstDecision.id, { read: false });
    assert.equal(reread.read_at, null);
    assert.equal(reread.closed_at, answered.closed_at);
    const readAgain = store.updateCallout(firstDecision.id, { read: true });
    assert.equal(typeof readAgain.read_at, 'number');
  } finally {
    store.close();
  }
});

test('callout limits, trimming, types and unknown fields', () => {
  const store = openStore(':memory:');
  try {
    const board = store.createProject({ name: 'Limits', key: 'LM' });
    const card = store.createCard(board.columns[0].id, { title: 'Card' });
    const agent64 = 'A'.repeat(64);
    const title200 = 'T'.repeat(200);
    const body20000 = 'B'.repeat(20000);

    const full = store.addCallout({
      kind: 'note',
      agent: `  ${agent64}  `,
      title: ` ${title200} `,
      body: `${body20000}  `,
      card: card.id,
    });
    assert.equal(full.agent, agent64);
    assert.equal(full.title, title200);
    assert.equal(full.body, body20000);
    const leadingBody = store.addCallout({
      kind: 'note',
      agent: 'a',
      title: 'Leading body',
      body: '  keep leading  ',
    });
    assert.equal(leadingBody.body, '  keep leading');

    expectCode(() => store.addCallout({ kind: 'note', agent: 'a', title: 'x', extra: 1 }), 'invalid');
    expectCode(() => store.addCallout({ agent: 'a', title: 'x' }), 'invalid');
    expectCode(() => store.addCallout({ kind: 'note', title: 'x' }), 'invalid');
    expectCode(() => store.addCallout({ kind: 'note', agent: 'a' }), 'invalid');
    expectCode(() => store.addCallout({ kind: 'note', agent: 'a', title: 'x', body: 5 }), 'invalid');
    expectCode(() => store.addCallout({ kind: 'note', agent: 'a', title: 'x', card: 5 }), 'invalid');
    expectCode(() => store.addCallout({ kind: 'note', agent: 'a', title: 'x', card: 'LM-99' }), 'not_found');
    expectCode(() => store.addCallout({ kind: 'other', agent: 'a', title: 'x' }), 'invalid');
    expectCode(() => store.addCallout({ kind: 'note', agent: 'A'.repeat(65), title: 'x' }), 'invalid');
    expectCode(() => store.addCallout({ kind: 'note', agent: 'a\nb', title: 'x' }), 'invalid');
    expectCode(() => store.addCallout({ kind: 'note', agent: '', title: 'x' }), 'invalid');
    expectCode(() => store.addCallout({ kind: 'note', agent: 'a', title: 'T'.repeat(201) }), 'invalid');
    expectCode(() => store.addCallout({ kind: 'note', agent: 'a', title: 'a\nb' }), 'invalid');
    expectCode(() => store.addCallout({ kind: 'note', agent: 'a', title: '' }), 'invalid');
    expectCode(() => store.addCallout({ kind: 'note', agent: 'a', title: 'x', body: 'B'.repeat(20001) }), 'invalid');

    const whitespaceBody = store.addCallout({
      kind: 'note',
      agent: 'a',
      title: 'x',
      body: '   ',
    });
    assert.equal(whitespaceBody.body, '');

    const decision = store.addCallout({ kind: 'decision', agent: 'a', title: 'Decide' });
    const answer20000 = 'X'.repeat(20000);
    const answered = store.updateCallout(decision.id, { answer: `${answer20000}  ` });
    assert.equal(answered.answer, answer20000);
    expectCode(() => store.updateCallout(decision.id, { answer: 'again' }), 'conflict');
    const decision2 = store.addCallout({ kind: 'decision', agent: 'a', title: 'Decide 2' });
    expectCode(
      () => store.updateCallout(decision2.id, { answer: 'X'.repeat(20001) }),
      'invalid',
    );
    expectCode(() => store.updateCallout(decision2.id, { answer: '   ' }), 'invalid');
    expectCode(() => store.updateCallout(decision2.id, { answer: '' }), 'invalid');
    const leadingAnswer = store.updateCallout(decision2.id, { answer: '  keep leading  ' });
    assert.equal(leadingAnswer.answer, '  keep leading');
  } finally {
    store.close();
  }
});

test('callouts on archived items, deleted cards and deleted projects', () => {
  const store = openStore(':memory:');
  try {
    const board = store.createProject({ name: 'Archive', key: 'AR' });
    const card = store.createCard(board.columns[0].id, { title: 'Card' });
    store.updateCard(card.id, { archived: true });
    const onArchivedCard = store.addCallout({
      kind: 'note',
      agent: 't9',
      title: 'On archived card',
      card: card.id,
    });
    assert.equal(onArchivedCard.card, card.id);

    store.updateProject(board.project.id, { archived: true });
    const inArchivedProject = store.addCallout({
      kind: 'decision',
      agent: 't9',
      title: 'In archived project',
      card: card.id,
    });
    assert.equal(inArchivedProject.card, card.id);
    assert.equal(typeof store.updateCallout(inArchivedProject.id, { read: true }).read_at, 'number');
    assert.equal(store.listCallouts({ agent: 't9', pending: true }).length, 2);

    store.updateProject(board.project.id, { archived: false });
    store.deleteCard(card.id);
    const keptAfterCardDelete = store.getCallout(onArchivedCard.id);
    assert.equal(keptAfterCardDelete.card, null);
    assert.equal(store.getCallout(inArchivedProject.id).card, null);
    assert.deepEqual(store.listCallouts({ agent: 't9' }).map((item) => item.id), [
      inArchivedProject.id,
      onArchivedCard.id,
    ]);

    const other = store.createProject({ name: 'Other', key: 'OT' });
    const otherCard = store.createCard(other.columns[0].id, { title: 'Other card' });
    const attached = store.addCallout({
      kind: 'note',
      agent: 't9',
      title: 'Attached then removed',
      card: otherCard.id,
    });
    const loose = store.addCallout({ kind: 'note', agent: 't9', title: 'Loose' });
    store.deleteProject(other.project.id);
    assert.equal(store.getCallout(attached.id).card, null);
    assert.equal(store.getCallout(loose.id).card, null);
    assert.equal(store.listCallouts({ agent: 't9' }).length, 4);
  } finally {
    store.close();
  }
});

test('a version 2 database is copied, then upgraded with its data kept', (t) => {
  const dir = tempDir(t);
  const dbPath = path.join(dir, 'kanban.db');
  const old = new DatabaseSync(dbPath);
  old.exec(`
    CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE projects (id TEXT PRIMARY KEY, name TEXT NOT NULL, folder TEXT,
      next_number INTEGER NOT NULL DEFAULT 1, archived_at INTEGER,
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
    CREATE TABLE columns (id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      name TEXT NOT NULL, position INTEGER NOT NULL, done INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE cards (id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      column_id INTEGER NOT NULL REFERENCES columns(id), position INTEGER NOT NULL,
      title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', agent TEXT,
      rev INTEGER NOT NULL DEFAULT 1, archived_at INTEGER,
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, priority INTEGER);
    CREATE TABLE links (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL,
      from_card TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
      to_card TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
      UNIQUE (kind, from_card, to_card));
    CREATE TABLE notes (id INTEGER PRIMARY KEY AUTOINCREMENT,
      card_id TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
      author TEXT NOT NULL, body TEXT NOT NULL, created_at INTEGER NOT NULL);
    INSERT INTO meta VALUES ('schema_version', '2'), ('rev', '7');
    INSERT INTO projects VALUES ('V2', 'Version Two', '/tmp/v2', 2, NULL, 1, 1);
    INSERT INTO columns VALUES (1, 'V2', 'To do', 0, 0);
    INSERT INTO cards VALUES ('V2-1', 'V2', 1, 0, 'Kept card', 'Text', NULL, 1, NULL, 1, 1, NULL);
    INSERT INTO notes VALUES (1, 'V2-1', 'you', 'Kept note', 1);
  `);
  old.close();

  let store = openStore(dbPath);
  assert.equal(store.getRev(), 7);
  const card = store.getCard('V2-1');
  assert.equal(card.title, 'Kept card');
  assert.equal(card.notes[0].body, 'Kept note');
  assert.deepEqual(card.callouts, []);
  const callout = store.addCallout({
    kind: 'note',
    agent: 't9',
    title: 'After upgrade',
    card: card.id,
  });
  assert.equal(callout.card, 'V2-1');
  store.close();

  const check = new DatabaseSync(dbPath);
  assert.equal(check.prepare("SELECT value FROM meta WHERE key = 'schema_version'").get().value, '7');
  assert.equal(check.prepare('SELECT COUNT(*) AS n FROM callouts').get().n, 1);
  check.close();
  assert.equal(fs.readdirSync(dir).filter((name) => name.startsWith('kanban.db.v1-')).length, 0);
  assert.equal(fs.readdirSync(dir).filter((name) => name.startsWith('kanban.db.v2-')).length, 1);

  store = openStore(dbPath);
  assert.equal(store.getCallout(callout.id).title, 'After upgrade');
  store.close();
});

test('callout options: rules, limits and round trips', () => {
  const store = openStore(':memory:');
  try {
    const board = store.createProject({ name: 'Options', key: 'OP' });
    const card = store.createCard(board.columns[0].id, { title: 'Card' });

    const decision = store.addCallout({
      kind: 'decision',
      agent: 't9',
      title: 'Pick one',
      body: 'Details',
      card: card.id,
      options: ['  Keep it  ', 'Drop it'],
    });
    assert.deepEqual(decision.options, ['Keep it', 'Drop it']);
    assert.deepEqual(store.getCallout(decision.id).options, ['Keep it', 'Drop it']);
    assert.deepEqual(store.listCallouts().find((item) => item.id === decision.id).options, [
      'Keep it',
      'Drop it',
    ]);
    assert.deepEqual(store.getCard('op-1').callouts.find((item) => item.id === decision.id).options, [
      'Keep it',
      'Drop it',
    ]);
    assert.deepEqual(store.updateCallout(decision.id, { read: true }).options, ['Keep it', 'Drop it']);

    const noOptions = store.addCallout({ kind: 'decision', agent: 't9', title: 'No options' });
    assert.equal(noOptions.options, null);
    const nullOptions = store.addCallout({
      kind: 'decision',
      agent: 't9',
      title: 'Null options',
      options: null,
    });
    assert.equal(nullOptions.options, null);
    const note = store.addCallout({ kind: 'note', agent: 't9', title: 'Note' });
    assert.equal(note.options, null);

    // Two and six choices are allowed.
    assert.deepEqual(
      store.addCallout({ kind: 'decision', agent: 't9', title: 'Two', options: ['A', 'B'] }).options,
      ['A', 'B'],
    );
    const six = ['A', 'B', 'C', 'D', 'E', 'F'];
    assert.deepEqual(
      store.addCallout({ kind: 'decision', agent: 't9', title: 'Six', options: six }).options,
      six,
    );

    const option80 = 'O'.repeat(160);
    assert.deepEqual(
      store.addCallout({ kind: 'decision', agent: 't9', title: 'Limits', options: ['a', option80] }).options,
      ['a', option80],
    );

    expectCode(
      () => store.addCallout({ kind: 'note', agent: 't9', title: 'Note', options: ['A', 'B'] }),
      'invalid',
    );
    expectCode(
      () => store.addCallout({ kind: 'decision', agent: 't9', title: 'One', options: ['A'] }),
      'invalid',
    );
    expectCode(
      () => store.addCallout({ kind: 'decision', agent: 't9', title: 'Zero', options: [] }),
      'invalid',
    );
    expectCode(
      () =>
        store.addCallout({
          kind: 'decision',
          agent: 't9',
          title: 'Seven',
          options: ['A', 'B', 'C', 'D', 'E', 'F', 'G'],
        }),
      'invalid',
    );
    expectCode(
      () => store.addCallout({ kind: 'decision', agent: 't9', title: 'Empty', options: ['A', '  '] }),
      'invalid',
    );
    expectCode(
      () =>
        store.addCallout({
          kind: 'decision',
          agent: 't9',
          title: 'Long',
          options: ['A', 'O'.repeat(161)],
        }),
      'invalid',
    );
    expectCode(
      () =>
        store.addCallout({
          kind: 'decision',
          agent: 't9',
          title: 'Newline',
          options: ['A', 'B\nC'],
        }),
      'invalid',
    );
    expectCode(
      () =>
        store.addCallout({
          kind: 'decision',
          agent: 't9',
          title: 'Return',
          options: ['A', 'B\rC'],
        }),
      'invalid',
    );
    expectCode(
      () =>
        store.addCallout({
          kind: 'decision',
          agent: 't9',
          title: 'Case',
          options: ['Yes', ' yes '],
        }),
      'invalid',
    );
    expectCode(
      () =>
        store.addCallout({
          kind: 'decision',
          agent: 't9',
          title: 'Not list',
          options: 'A, B',
        }),
      'invalid',
    );
    expectCode(
      () =>
        store.addCallout({
          kind: 'decision',
          agent: 't9',
          title: 'Not strings',
          options: [1, 2],
        }),
      'invalid',
    );
    expectCode(
      () => store.updateCallout(decision.id, { options: ['X', 'Y'] }),
      'invalid',
    );
  } finally {
    store.close();
  }
});

test('a version 3 database is copied, then upgraded with callouts kept', (t) => {
  const dir = tempDir(t);
  const dbPath = path.join(dir, 'kanban.db');
  const old = new DatabaseSync(dbPath);
  old.exec(`
    CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE projects (id TEXT PRIMARY KEY, name TEXT NOT NULL, folder TEXT,
      next_number INTEGER NOT NULL DEFAULT 1, archived_at INTEGER,
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
    CREATE TABLE columns (id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      name TEXT NOT NULL, position INTEGER NOT NULL, done INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE cards (id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      column_id INTEGER NOT NULL REFERENCES columns(id), position INTEGER NOT NULL,
      title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', agent TEXT,
      rev INTEGER NOT NULL DEFAULT 1, archived_at INTEGER,
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, priority INTEGER);
    CREATE TABLE links (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL,
      from_card TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
      to_card TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
      UNIQUE (kind, from_card, to_card));
    CREATE TABLE notes (id INTEGER PRIMARY KEY AUTOINCREMENT,
      card_id TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
      author TEXT NOT NULL, body TEXT NOT NULL, created_at INTEGER NOT NULL);
    CREATE TABLE callouts (id INTEGER PRIMARY KEY AUTOINCREMENT,
      kind TEXT NOT NULL, agent TEXT NOT NULL,
      card_id TEXT REFERENCES cards(id) ON DELETE SET NULL,
      title TEXT NOT NULL, body TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL, read_at INTEGER, closed_at INTEGER, answer TEXT);
    INSERT INTO meta VALUES ('schema_version', '3'), ('rev', '7');
    INSERT INTO projects VALUES ('V3', 'Version Three', '/tmp/v3', 2, NULL, 1, 1);
    INSERT INTO columns VALUES (1, 'V3', 'To do', 0, 0);
    INSERT INTO cards VALUES ('V3-1', 'V3', 1, 0, 'Kept card', 'Text', NULL, 1, NULL, 1, 1, NULL);
    INSERT INTO notes VALUES (1, 'V3-1', 'you', 'Kept note', 1);
    INSERT INTO callouts (id, kind, agent, card_id, title, body, created_at, read_at, closed_at, answer)
      VALUES (1, 'decision', 't9', 'V3-1', 'Keep?', 'Body', 5, NULL, NULL, NULL);
  `);
  old.close();

  let store = openStore(dbPath);
  assert.equal(store.getRev(), 7);
  assert.equal(store.getCallout(1).title, 'Keep?');
  assert.equal(store.getCallout(1).options, null);
  assert.equal(store.getCallout(1).multiple, false);
  assert.equal(store.listCallouts()[0].options, null);
  assert.equal(store.getCard('V3-1').callouts[0].options, null);
  const added = store.addCallout({
    kind: 'decision',
    agent: 't9',
    title: 'After upgrade',
    options: ['A', 'B'],
  });
  assert.deepEqual(added.options, ['A', 'B']);
  store.close();

  const copies = fs.readdirSync(dir).filter((name) => name.startsWith('kanban.db.v3-'));
  assert.equal(copies.length, 1);
  const copy = new DatabaseSync(path.join(dir, copies[0]));
  assert.equal(copy.prepare("SELECT value FROM meta WHERE key = 'schema_version'").get().value, '3');
  assert.equal(copy.prepare('SELECT COUNT(*) AS n FROM callouts').get().n, 1);
  assert.equal(
    copy.prepare('PRAGMA table_info(callouts)').all().some((column) => column.name === 'options'),
    false,
  );
  copy.close();

  const check = new DatabaseSync(dbPath);
  assert.equal(check.prepare("SELECT value FROM meta WHERE key = 'schema_version'").get().value, '7');
  assert.equal(check.prepare('SELECT COUNT(*) AS n FROM callouts').get().n, 2);
  assert.equal(
    check.prepare('PRAGMA table_info(callouts)').all().some((column) => column.name === 'options'),
    true,
  );
  assert.equal(
    check.prepare('PRAGMA table_info(callouts)').all().some((column) => column.name === 'multiple'),
    true,
  );
  check.close();
  assert.equal(fs.readdirSync(dir).filter((name) => name.startsWith('kanban.db.v2-')).length, 0);

  store = openStore(dbPath);
  assert.equal(store.getCallout(1).title, 'Keep?');
  assert.equal(store.getCallout(1).options, null);
  assert.deepEqual(store.getCallout(added.id).options, ['A', 'B']);
  store.close();
  assert.equal(fs.readdirSync(dir).filter((name) => name.startsWith('kanban.db.v3-')).length, 1);
});

test('a version 4 database is copied, then upgraded with callouts kept', (t) => {
  const dir = tempDir(t);
  const dbPath = path.join(dir, 'kanban.db');
  const old = new DatabaseSync(dbPath);
  old.exec(`
    CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE projects (id TEXT PRIMARY KEY, name TEXT NOT NULL, folder TEXT,
      next_number INTEGER NOT NULL DEFAULT 1, archived_at INTEGER,
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
    CREATE TABLE columns (id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      name TEXT NOT NULL, position INTEGER NOT NULL, done INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE cards (id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      column_id INTEGER NOT NULL REFERENCES columns(id), position INTEGER NOT NULL,
      title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', agent TEXT,
      rev INTEGER NOT NULL DEFAULT 1, archived_at INTEGER,
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, priority INTEGER);
    CREATE TABLE links (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL,
      from_card TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
      to_card TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
      UNIQUE (kind, from_card, to_card));
    CREATE TABLE notes (id INTEGER PRIMARY KEY AUTOINCREMENT,
      card_id TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
      author TEXT NOT NULL, body TEXT NOT NULL, created_at INTEGER NOT NULL);
    CREATE TABLE callouts (id INTEGER PRIMARY KEY AUTOINCREMENT,
      kind TEXT NOT NULL, agent TEXT NOT NULL,
      card_id TEXT REFERENCES cards(id) ON DELETE SET NULL,
      title TEXT NOT NULL, body TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL, read_at INTEGER, closed_at INTEGER, answer TEXT,
      options TEXT);
    INSERT INTO meta VALUES ('schema_version', '4'), ('rev', '7');
    INSERT INTO projects VALUES ('V4', 'Version Four', '/tmp/v4', 2, NULL, 1, 1);
    INSERT INTO columns VALUES (1, 'V4', 'To do', 0, 0);
    INSERT INTO cards VALUES ('V4-1', 'V4', 1, 0, 'Kept card', 'Text', NULL, 1, NULL, 1, 1, NULL);
    INSERT INTO callouts (id, kind, agent, card_id, title, body, created_at, read_at, closed_at, answer, options)
      VALUES (1, 'decision', 't9', 'V4-1', 'Keep?', 'Body', 5, NULL, NULL, NULL, '["Keep","Drop"]');
  `);
  old.close();

  let store = openStore(dbPath);
  assert.equal(store.getRev(), 7);
  assert.deepEqual(store.getCallout(1).options, ['Keep', 'Drop']);
  assert.equal(store.getCallout(1).multiple, false);
  assert.equal(store.listCallouts()[0].multiple, false);
  assert.equal(store.getCard('V4-1').callouts[0].multiple, false);
  const added = store.addCallout({
    kind: 'decision',
    agent: 't9',
    title: 'After upgrade',
    options: ['A', 'B'],
    multiple: true,
  });
  assert.equal(added.multiple, true);
  store.close();

  const copies = fs.readdirSync(dir).filter((name) => name.startsWith('kanban.db.v4-'));
  assert.equal(copies.length, 1);
  const copy = new DatabaseSync(path.join(dir, copies[0]));
  assert.equal(copy.prepare("SELECT value FROM meta WHERE key = 'schema_version'").get().value, '4');
  assert.equal(copy.prepare('SELECT COUNT(*) AS n FROM callouts').get().n, 1);
  assert.equal(
    copy.prepare('PRAGMA table_info(callouts)').all().some((column) => column.name === 'multiple'),
    false,
  );
  copy.close();

  const check = new DatabaseSync(dbPath);
  assert.equal(check.prepare("SELECT value FROM meta WHERE key = 'schema_version'").get().value, '7');
  assert.equal(check.prepare('SELECT multiple FROM callouts WHERE id = 1').get().multiple, 0);
  assert.equal(check.prepare('SELECT COUNT(*) AS n FROM callouts').get().n, 2);
  check.close();
  assert.equal(fs.readdirSync(dir).filter((name) => name.startsWith('kanban.db.v3-')).length, 0);

  store = openStore(dbPath);
  assert.equal(store.getCallout(1).multiple, false);
  assert.equal(store.getCallout(added.id).multiple, true);
  store.close();
  assert.equal(fs.readdirSync(dir).filter((name) => name.startsWith('kanban.db.v4-')).length, 1);
});

test('callout multiple: rules, types and round trips', () => {
  const store = openStore(':memory:');
  try {
    const board = store.createProject({ name: 'Multiple', key: 'MU' });
    store.createCard(board.columns[0].id, { title: 'Card' });
    const revBefore = store.getRev();
    const many = store.addCallout({
      kind: 'decision',
      agent: 't9',
      title: 'Pick some',
      card: 'mu-1',
      options: ['A', 'B', 'C'],
      multiple: true,
    });
    assert.equal(many.multiple, true);
    assert.equal(store.getRev(), revBefore + 1);
    assert.equal(store.getCallout(many.id).multiple, true);
    assert.equal(store.listCallouts().find((item) => item.id === many.id).multiple, true);
    assert.equal(store.getCard('mu-1').callouts.find((item) => item.id === many.id).multiple, true);
    assert.equal(store.updateCallout(many.id, { answer: 'A, C' }).multiple, true);

    const one = store.addCallout({
      kind: 'decision',
      agent: 't9',
      title: 'Pick one',
      options: ['A', 'B'],
      multiple: false,
    });
    assert.equal(one.multiple, false);
    assert.equal(store.addCallout({ kind: 'decision', agent: 't9', title: 'Plain' }).multiple, false);
    assert.equal(store.addCallout({ kind: 'note', agent: 't9', title: 'Note' }).multiple, false);
    assert.equal(
      store.addCallout({ kind: 'note', agent: 't9', title: 'Note', multiple: false }).multiple,
      false,
    );

    const count = store.listCallouts().length;
    const rev = store.getRev();
    expectCode(
      () => store.addCallout({ kind: 'note', agent: 't9', title: 'Note', multiple: true }),
      'invalid',
    );
    expectCode(
      () => store.addCallout({ kind: 'decision', agent: 't9', title: 'Bare', multiple: true }),
      'invalid',
    );
    expectCode(
      () =>
        store.addCallout({ kind: 'decision', agent: 't9', title: 'Null', options: null, multiple: true }),
      'invalid',
    );
    for (const value of ['true', 1, null, []]) {
      expectCode(
        () =>
          store.addCallout({
            kind: 'decision',
            agent: 't9',
            title: 'Type',
            options: ['A', 'B'],
            multiple: value,
          }),
        'invalid',
      );
    }
    assert.throws(
      () => store.addCallout({ kind: 'note', agent: 't9', title: 'Note', multiple: true }),
      /note cannot allow multiple/,
    );
    assert.throws(
      () => store.addCallout({ kind: 'decision', agent: 't9', title: 'Bare', multiple: true }),
      /only when it has options/,
    );
    assert.throws(
      () =>
        store.addCallout({ kind: 'decision', agent: 't9', title: 'Type', options: ['A', 'B'], multiple: 'yes' }),
      /Callout multiple must be true or false/,
    );
    assert.equal(store.listCallouts().length, count);
    assert.equal(store.getRev(), rev);
    expectCode(() => store.updateCallout(one.id, { multiple: true }), 'invalid');
    assert.equal(store.getCallout(one.id).multiple, false);
  } finally {
    store.close();
  }
});

test('a version 5 database is copied, then upgraded to version 7 with its data kept', (t) => {
  const dir = tempDir(t);
  const dbPath = path.join(dir, 'kanban.db');
  const old = new DatabaseSync(dbPath);
  old.exec(`
    CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE projects (id TEXT PRIMARY KEY, name TEXT NOT NULL, folder TEXT,
      next_number INTEGER NOT NULL DEFAULT 1, archived_at INTEGER,
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
    CREATE TABLE columns (id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      name TEXT NOT NULL, position INTEGER NOT NULL, done INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE cards (id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      column_id INTEGER NOT NULL REFERENCES columns(id), position INTEGER NOT NULL,
      title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', agent TEXT,
      rev INTEGER NOT NULL DEFAULT 1, archived_at INTEGER,
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, priority INTEGER);
    CREATE TABLE links (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL,
      from_card TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
      to_card TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
      UNIQUE (kind, from_card, to_card));
    CREATE TABLE notes (id INTEGER PRIMARY KEY AUTOINCREMENT,
      card_id TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
      author TEXT NOT NULL, body TEXT NOT NULL, created_at INTEGER NOT NULL);
    CREATE TABLE callouts (id INTEGER PRIMARY KEY AUTOINCREMENT,
      kind TEXT NOT NULL, agent TEXT NOT NULL,
      card_id TEXT REFERENCES cards(id) ON DELETE SET NULL,
      title TEXT NOT NULL, body TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL, read_at INTEGER, closed_at INTEGER, answer TEXT,
      options TEXT, multiple INTEGER NOT NULL DEFAULT 0);
    CREATE INDEX cards_by_column ON cards(column_id, position);
    INSERT INTO meta VALUES ('schema_version', '5'), ('rev', '7');
    INSERT INTO projects VALUES ('V5', 'Version Five', '/tmp/v5', 2, NULL, 1, 1);
    INSERT INTO columns VALUES (1, 'V5', 'To do', 0, 0);
    INSERT INTO cards VALUES ('V5-1', 'V5', 1, 0, 'Kept card', 'Text', NULL, 1, NULL, 1, 1, NULL);
    INSERT INTO notes VALUES (1, 'V5-1', 't9', 'Kept note', 2);
    INSERT INTO callouts (id, kind, agent, card_id, title, created_at, multiple)
      VALUES (1, 'decision', 't9', 'V5-1', 'Keep?', 5, 1);
  `);
  old.close();

  let store = openStore(dbPath);
  assert.equal(store.getRev(), 7);
  const card = store.getCard('V5-1');
  assert.equal(card.title, 'Kept card');
  assert.deepEqual(card.features, []);
  assert.equal(card.notes[0].body, 'Kept note');
  assert.equal(store.getCallout(1).multiple, true);
  const board = store.getBoard('V5');
  assert.deepEqual(board.features, []);
  assert.deepEqual(board.columns[0].cards[0].features, []);
  const feature = store.createFeature('V5', { slug: 'after-upgrade', title: 'After upgrade' });
  store.updateCard('V5-1', { features: ['after-upgrade'] });
  store.close();

  const copies = fs.readdirSync(dir).filter((name) => name.startsWith('kanban.db.v5-'));
  assert.equal(copies.length, 1);
  const copy = new DatabaseSync(path.join(dir, copies[0]));
  assert.equal(copy.prepare("SELECT value FROM meta WHERE key = 'schema_version'").get().value, '5');
  assert.equal(
    copy.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'features'").get(),
    undefined,
  );
  copy.close();

  const check = new DatabaseSync(dbPath);
  assert.equal(check.prepare("SELECT value FROM meta WHERE key = 'schema_version'").get().value, '7');
  assert.ok(
    check
      .prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'card_features_by_feature'")
      .get(),
  );
  assert.equal(check.prepare('SELECT COUNT(*) AS n FROM card_features').get().n, 1);
  check.close();

  store = openStore(dbPath);
  assert.deepEqual(store.getCard('V5-1').features, ['after-upgrade']);
  assert.equal(store.getBoard('V5').features[0].id, feature.id);
  store.close();
  assert.equal(fs.readdirSync(dir).filter((name) => name.startsWith('kanban.db.v5-')).length, 1);
});

test('features: create, rename, archive, restore and delete', () => {
  const store = openStore(':memory:');
  try {
    const board = store.createProject({ name: 'Mission Control' });
    const todo = board.columns[0].id;
    const card = store.createCard(todo, { title: 'Work' });
    const rev = store.getRev();

    const feature = store.createFeature('mc', { slug: '  phone-backgrounds ', title: ' Phone backgrounds ' });
    assert.equal(store.getRev(), rev + 1);
    assert.deepEqual(Object.keys(feature), [
      'id', 'slug', 'title', 'archived', 'state', 'cards', 'open', 'last_activity', 'created_at', 'updated_at',
    ]);
    assert.equal(feature.slug, 'phone-backgrounds');
    assert.equal(feature.title, 'Phone backgrounds');
    assert.equal(feature.archived, false);
    assert.equal(feature.state, 'no_cards');
    assert.deepEqual(feature.cards, []);
    assert.equal(feature.open, 0);
    assert.equal(feature.last_activity, null);

    store.updateCard(card.id, { features: ['phone-backgrounds'] });
    const renamed = store.updateFeature(feature.id, { title: 'Backgrounds on the phone' });
    assert.equal(renamed.title, 'Backgrounds on the phone');
    assert.equal(renamed.slug, 'phone-backgrounds');
    assert.ok(renamed.updated_at >= feature.updated_at);

    // A patch that changes nothing bumps nothing.
    const before = store.getRev();
    store.updateFeature(feature.id, { title: 'Backgrounds on the phone', archived: false });
    assert.equal(store.getRev(), before);

    const archived = store.updateFeature(feature.id, { archived: true });
    assert.equal(archived.archived, true);
    let current = store.getBoard('MC');
    assert.deepEqual(current.features, []);
    assert.equal(current.archived_features, undefined);
    assert.deepEqual(current.columns[0].cards[0].features, []);
    assert.deepEqual(store.getCard(card.id).features, []);
    current = store.getBoard('MC', { archived: true });
    assert.deepEqual(current.archived_features.map((item) => item.slug), ['phone-backgrounds']);
    assert.deepEqual(current.archived_features[0].cards, [card.id]);

    const restored = store.updateFeature(feature.id, { archived: false });
    assert.equal(restored.archived, false);
    assert.deepEqual(store.getCard(card.id).features, ['phone-backgrounds']);
    assert.deepEqual(store.getBoard('MC', { archived: true }).archived_features, []);

    store.deleteFeature(feature.id);
    assert.deepEqual(store.getBoard('MC').features, []);
    assert.deepEqual(store.getCard(card.id).features, []);
    expectCode(() => store.updateFeature(feature.id, { title: 'Gone' }), 'not_found');
    expectCode(() => store.deleteFeature(feature.id), 'not_found');
    // The slug is free again once the feature is deleted.
    store.createFeature('MC', { slug: 'phone-backgrounds', title: 'Again' });

    // Deleting the project takes its features with it.
    store.deleteProject('MC');
    store.createProject({ name: 'Mission Control' });
    store.createFeature('MC', { slug: 'phone-backgrounds', title: 'Fresh' });
  } finally {
    store.close();
  }
});

test('feature refusals and limits', () => {
  const store = openStore(':memory:');
  try {
    const board = store.createProject({ name: 'Mission Control' });
    const other = store.createProject({ name: 'Other Project', key: 'OP' });
    const card = store.createCard(board.columns[0].id, { title: 'Work' });
    store.createFeature('OP', { slug: 'elsewhere', title: 'Elsewhere' });

    for (const slug of ['Bad', 'bad slug', '-lead', 'trail-', 'double--dash', '', 'a'.repeat(61), 'under_score', 7]) {
      assert.throws(
        () => store.createFeature('MC', { slug, title: 'X' }),
        (err) => err.code === 'invalid' && err.message === 'Feature slug must be kebab-case, 1 to 60 characters, like phone-backgrounds.',
        `slug ${slug}`,
      );
    }
    store.createFeature('MC', { slug: 'a'.repeat(60), title: 'Long slug' });
    store.createFeature('MC', { slug: 'v2-sync', title: 'X'.repeat(200) });
    expectCode(() => store.createFeature('MC', { slug: 'long-title', title: 'X'.repeat(201) }), 'invalid');
    expectCode(() => store.createFeature('MC', { slug: 'empty-title', title: '  ' }), 'invalid');
    expectCode(() => store.createFeature('MC', { slug: 'two-lines', title: 'A\nB' }), 'invalid');
    expectCode(() => store.createFeature('MC', { slug: 'no-title' }), 'invalid');
    expectCode(() => store.createFeature('MC', { title: 'No slug' }), 'invalid');
    expectCode(() => store.createFeature('MC', { slug: 'x', title: 'X', extra: 1 }), 'invalid');
    expectCode(() => store.createFeature('NOPE', { slug: 'x', title: 'X' }), 'not_found');

    const taken = store.createFeature('MC', { slug: 'taken', title: 'Taken' });
    assert.throws(
      () => store.createFeature('MC', { slug: 'taken', title: 'Again' }),
      (err) => err.code === 'conflict' && err.message === 'Feature taken already exists in project MC.',
    );
    store.updateFeature(taken.id, { archived: true });
    assert.throws(
      () => store.createFeature('MC', { slug: 'taken', title: 'Again' }),
      (err) =>
        err.code === 'conflict' &&
        err.message ===
          "Feature taken already exists in project MC but is archived. Ask the user to restore it from the board's Features list instead of creating it again.",
    );
    // The same slug in another project is fine.
    store.createFeature('OP', { slug: 'taken', title: 'Taken there' });

    // Card lists: unknown, other project, archived, type, slug and limit.
    assert.throws(
      () => store.updateCard(card.id, { features: ['missing'] }),
      (err) =>
        err.code === 'not_found' &&
        err.message === 'Feature missing was not found in project MC. Create it with create_feature first.',
    );
    expectCode(() => store.updateCard(card.id, { features: ['elsewhere'] }), 'not_found');
    assert.throws(
      () => store.updateCard(card.id, { features: ['taken'] }),
      (err) =>
        err.code === 'conflict' &&
        err.message === 'Feature taken in project MC is archived. Ask the user to restore it before adding cards to it.',
    );
    for (const features of ['v2-sync', [1], null, { a: 1 }]) {
      assert.throws(
        () => store.updateCard(card.id, { features }),
        (err) => err.code === 'invalid' && err.message === 'Card features must be a list of feature slugs.',
      );
    }
    expectCode(() => store.updateCard(card.id, { features: ['Not-Kebab'] }), 'invalid');

    for (let i = 1; i <= 10; i += 1) store.createFeature('MC', { slug: `f${i}`, title: `F${i}` });
    const ten = Array.from({ length: 10 }, (_, i) => `f${i + 1}`);
    assert.equal(store.updateCard(card.id, { features: ten }).features.length, 10);
    assert.throws(
      () => store.updateCard(card.id, { features: [...ten, 'v2-sync'] }),
      (err) => err.code === 'invalid' && err.message === 'A card can be in at most 10 features.',
    );
    // Duplicates count once.
    assert.equal(store.updateCard(card.id, { features: [...ten, 'f1', ' f2 '] }).features.length, 10);

    // 200 features per project, archived ones included. MC has 13 now.
    const count = store.getBoard('MC', { archived: true });
    let total = count.features.length + count.archived_features.length;
    assert.equal(total, 13);
    while (total < 200) {
      store.createFeature('MC', { slug: `fill-${total}`, title: 'Filler' });
      total += 1;
    }
    assert.throws(
      () => store.createFeature('MC', { slug: 'one-too-many', title: 'X' }),
      (err) =>
        err.code === 'invalid' && err.message === 'A project can have at most 200 features, archived ones included.',
    );

    // Patches and archived projects.
    expectCode(() => store.updateFeature(taken.id, {}), 'invalid');
    expectCode(() => store.updateFeature(taken.id, { slug: 'renamed' }), 'invalid');
    expectCode(() => store.updateFeature(taken.id, { archived: 'yes' }), 'invalid');
    expectCode(() => store.updateFeature(taken.id, { title: '' }), 'invalid');
    expectCode(() => store.updateFeature(9999, { title: 'X' }), 'not_found');
    const opFeature = store.getBoard('OP').features[0];
    store.updateProject('OP', { archived: true });
    expectCode(() => store.createFeature('OP', { slug: 'new-one', title: 'X' }), 'conflict');
    expectCode(() => store.updateFeature(opFeature.id, { title: 'X' }), 'conflict');
    expectCode(() => store.deleteFeature(opFeature.id), 'conflict');
    assert.equal(other.project.id, 'OP');
  } finally {
    store.close();
  }
});

test('card features replace the list, keep archived links and need no rev', () => {
  const store = openStore(':memory:');
  try {
    const board = store.createProject({ name: 'Mission Control' });
    const card = store.createCard(board.columns[0].id, { title: 'Work' });
    const archived = store.createCard(board.columns[0].id, { title: 'Old' });
    for (const slug of ['alpha', 'beta', 'gamma', 'old-work']) {
      store.createFeature('MC', { slug, title: slug });
    }

    let updated = store.updateCard(card.id, { features: ['gamma', 'alpha'] });
    assert.deepEqual(updated.features, ['alpha', 'gamma']);
    assert.equal(updated.rev, 1);
    updated = store.updateCard(card.id, { features: ['beta'] });
    assert.deepEqual(updated.features, ['beta']);

    // The same list again changes nothing.
    const rev = store.getRev();
    const stamp = store.getCard(card.id).updated_at;
    store.updateCard(card.id, { features: ['beta'] });
    assert.equal(store.getRev(), rev);
    assert.equal(store.getCard(card.id).updated_at, stamp);

    // An archived feature's link survives a new list, and comes back on restore.
    store.updateCard(card.id, { features: ['beta', 'old-work'] });
    const oldWork = store.getBoard('MC').features.find((item) => item.slug === 'old-work');
    store.updateFeature(oldWork.id, { archived: true });
    assert.deepEqual(store.getCard(card.id).features, ['beta']);
    store.updateCard(card.id, { features: ['alpha'] });
    assert.deepEqual(store.getCard(card.id).features, ['alpha']);
    store.updateFeature(oldWork.id, { archived: false });
    assert.deepEqual(store.getCard(card.id).features, ['alpha', 'old-work']);

    store.updateCard(card.id, { features: [] });
    assert.deepEqual(store.getCard(card.id).features, []);

    // Allowed on an archived card, which then isn't counted by the feature.
    store.updateCard(archived.id, { archived: true });
    assert.deepEqual(store.updateCard(archived.id, { features: ['gamma'] }).features, ['gamma']);
    const gamma = store.getBoard('MC', { archived: true }).features.find((item) => item.slug === 'gamma');
    assert.deepEqual(gamma.cards, []);
    assert.deepEqual(store.getBoard('MC', { archived: true }).archived[0].features, ['gamma']);

    // Deleting a card removes its links.
    store.updateCard(card.id, { features: ['alpha'] });
    store.deleteCard(card.id);
    const alpha = store.getBoard('MC').features.find((item) => item.slug === 'alpha');
    assert.deepEqual(alpha.cards, []);

    // Refused in an archived project.
    const next = store.createCard(board.columns[0].id, { title: 'Next' });
    store.updateProject('MC', { archived: true });
    expectCode(() => store.updateCard(next.id, { features: ['alpha'] }), 'conflict');
  } finally {
    store.close();
  }
});

test('feature states, last_activity reading notes, and board order', (t) => {
  const dir = tempDir(t);
  const dbPath = path.join(dir, 'kanban.db');
  const store = openStore(dbPath);
  const side = new DatabaseSync(dbPath);
  t.after(() => {
    side.close();
    store.close();
  });
  const day = 24 * 60 * 60 * 1000;
  const board = store.createProject({ name: 'Mission Control' });
  const [todo, doing, done] = board.columns.map((column) => column.id);
  for (const slug of ['active-one', 'done-one', 'empty-one', 'stale-one', 'noted-one']) {
    store.createFeature('MC', { slug, title: slug });
  }
  const a1 = store.createCard(doing, { title: 'A1' }).id;
  const a2 = store.createCard(todo, { title: 'A2' }).id;
  const a3 = store.createCard(done, { title: 'A3' }).id;
  store.updateCard(a1, { features: ['active-one'] });
  store.updateCard(a2, { features: ['active-one'] });
  store.updateCard(a3, { features: ['active-one', 'done-one'] });
  const s1 = store.createCard(todo, { title: 'S1' }).id;
  store.updateCard(s1, { features: ['stale-one'] });
  const n1 = store.createCard(todo, { title: 'N1' }).id;
  store.updateCard(n1, { features: ['noted-one'] });

  const old = Date.now() - 8 * day;
  side.prepare('UPDATE cards SET updated_at = ? WHERE id IN (?, ?)').run(old, s1, n1);
  const recentNote = store.addNote(n1, { author: 't9', body: 'Still on it' });
  const noteTime = Date.now() - day;
  side.prepare('UPDATE notes SET created_at = ? WHERE id = ?').run(noteTime, recentNote.id);

  const features = store.getBoard('MC').features;
  assert.deepEqual(features.map((item) => item.slug), ['active-one', 'done-one', 'empty-one', 'noted-one', 'stale-one']);
  const bySlug = Object.fromEntries(features.map((item) => [item.slug, item]));

  assert.equal(bySlug['active-one'].state, 'active');
  // Board order: column position, then card position.
  assert.deepEqual(bySlug['active-one'].cards, [a2, a1, a3]);
  assert.equal(bySlug['active-one'].open, 2);
  assert.equal(bySlug['done-one'].state, 'nothing_left');
  assert.equal(bySlug['done-one'].open, 0);
  assert.equal(bySlug['empty-one'].state, 'no_cards');
  assert.equal(bySlug['empty-one'].last_activity, null);
  assert.equal(bySlug['stale-one'].state, 'stale');
  assert.equal(bySlug['stale-one'].last_activity, old);
  // The card is old, but a note a day ago keeps the feature active.
  assert.equal(bySlug['noted-one'].state, 'active');
  assert.equal(bySlug['noted-one'].last_activity, noteTime);

  // Just under 7 days is not stale yet.
  const edge = Date.now() - 7 * day + 60000;
  side.prepare('UPDATE cards SET updated_at = ? WHERE id = ?').run(edge, s1);
  assert.equal(store.getBoard('MC').features.find((item) => item.slug === 'stale-one').state, 'active');

  // A stale feature whose open cards are all finished has nothing left.
  side.prepare('UPDATE cards SET updated_at = ? WHERE id = ?').run(old, s1);
  store.moveCard(s1, { column_id: done });
  side.prepare('UPDATE cards SET updated_at = ? WHERE id = ?').run(old, s1);
  assert.equal(store.getBoard('MC').features.find((item) => item.slug === 'stale-one').state, 'nothing_left');

  // Archived cards don't count: the feature has no cards left.
  store.updateCard(s1, { archived: true });
  assert.equal(store.getBoard('MC').features.find((item) => item.slug === 'stale-one').state, 'no_cards');
});

test('a version 6 database is copied, then upgraded to version 7 with its data kept', (t) => {
  const dir = tempDir(t);
  const dbPath = path.join(dir, 'kanban.db');
  const old = new DatabaseSync(dbPath);
  old.exec(`
    CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE projects (id TEXT PRIMARY KEY, name TEXT NOT NULL, folder TEXT,
      next_number INTEGER NOT NULL DEFAULT 1, archived_at INTEGER,
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
    CREATE TABLE columns (id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      name TEXT NOT NULL, position INTEGER NOT NULL, done INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE cards (id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      column_id INTEGER NOT NULL REFERENCES columns(id), position INTEGER NOT NULL,
      title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', agent TEXT,
      rev INTEGER NOT NULL DEFAULT 1, archived_at INTEGER,
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, priority INTEGER);
    CREATE TABLE links (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL,
      from_card TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
      to_card TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
      UNIQUE (kind, from_card, to_card));
    CREATE TABLE notes (id INTEGER PRIMARY KEY AUTOINCREMENT,
      card_id TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
      author TEXT NOT NULL, body TEXT NOT NULL, created_at INTEGER NOT NULL);
    CREATE TABLE callouts (id INTEGER PRIMARY KEY AUTOINCREMENT,
      kind TEXT NOT NULL, agent TEXT NOT NULL,
      card_id TEXT REFERENCES cards(id) ON DELETE SET NULL,
      title TEXT NOT NULL, body TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL, read_at INTEGER, closed_at INTEGER, answer TEXT,
      options TEXT, multiple INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE features (id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      slug TEXT NOT NULL, title TEXT NOT NULL, archived_at INTEGER,
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
      UNIQUE (project_id, slug));
    CREATE TABLE card_features (card_id TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
      feature_id INTEGER NOT NULL REFERENCES features(id) ON DELETE CASCADE,
      PRIMARY KEY (card_id, feature_id));
    CREATE INDEX cards_by_column ON cards(column_id, position);
    INSERT INTO meta VALUES ('schema_version', '6'), ('rev', '7');
    INSERT INTO projects VALUES ('V6', 'Version Six', '/tmp/v6', 2, NULL, 1, 1);
    INSERT INTO columns VALUES (1, 'V6', 'To do', 0, 0);
    INSERT INTO cards VALUES ('V6-1', 'V6', 1, 0, 'Kept card', 'Text', NULL, 1, NULL, 1, 1, NULL);
    INSERT INTO notes VALUES (1, 'V6-1', 't9', 'Kept note', 2);
    INSERT INTO callouts (id, kind, agent, card_id, title, created_at)
      VALUES (1, 'note', 't9', 'V6-1', 'Just so you know', 5);
    INSERT INTO features VALUES (1, 'V6', 'kept-feature', 'Kept feature', NULL, 1, 1);
    INSERT INTO card_features VALUES ('V6-1', 1);
  `);
  old.close();

  let store = openStore(dbPath);
  assert.equal(store.getRev(), 7);
  const card = store.getCard('V6-1');
  assert.equal(card.title, 'Kept card');
  assert.deepEqual(card.items, []);
  assert.deepEqual(card.events, []);
  assert.deepEqual(card.tags, []);
  assert.deepEqual(card.features, ['kept-feature']);
  assert.equal(card.notes[0].body, 'Kept note');
  assert.equal(card.callouts.length, 1);
  const summary = store.getBoard('V6').columns[0].cards[0];
  assert.deepEqual(summary.items, { done: 0, total: 0 });
  assert.deepEqual(summary.tags, []);

  const added = store.addItems('V6-1', { items: [{ text: 'After upgrade' }] });
  assert.equal(added.items[0].text, 'After upgrade');
  assert.deepEqual(store.getCard('V6-1').events, []);
  store.updateItem(added.items[0].id, { state: 'done' }, { actor: 't9' });
  assert.deepEqual(store.getCard('V6-1').events.map((event) => event.kind), ['item_done']);
  store.close();

  const copies = fs.readdirSync(dir).filter((name) => name.startsWith('kanban.db.v6-'));
  assert.equal(copies.length, 1);
  const copy = new DatabaseSync(path.join(dir, copies[0]));
  assert.equal(copy.prepare("SELECT value FROM meta WHERE key = 'schema_version'").get().value, '6');
  assert.equal(
    copy.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'card_items'").get(),
    undefined,
  );
  assert.equal(copy.prepare('SELECT COUNT(*) AS n FROM card_features').get().n, 1);
  copy.close();

  const check = new DatabaseSync(dbPath);
  assert.equal(check.prepare("SELECT value FROM meta WHERE key = 'schema_version'").get().value, '7');
  for (const name of ['card_items_by_card', 'card_events_by_card']) {
    assert.ok(
      check.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND name = ?").get(name),
      name,
    );
  }
  check.close();

  store = openStore(dbPath);
  assert.equal(store.getCard('V6-1').items[0].state, 'done');
  assert.deepEqual(store.getCard('V6-1').events.map((event) => event.kind), ['item_done']);
  store.close();
  assert.equal(fs.readdirSync(dir).filter((name) => name.startsWith('kanban.db.v6-')).length, 1);
});

test('checklist items: add, tick, skip, reopen, edit, move and delete with dense positions', () => {
  const store = openStore(':memory:');
  try {
    const board = store.createProject({ name: 'Checklist' });
    const todo = board.columns[0].id;
    const card = store.createCard(todo, { title: 'Work' });
    const added = store.addItems(card.id, {
      items: [
        { text: 'A' },
        { text: 'B', kind: 'check' },
        { text: 'C', kind: 'human_check' },
      ],
    });
    assert.deepEqual(
      added.items.map((item) => [item.position, item.kind, item.state, item.note, item.done_by, item.done_at]),
      [
        [0, 'todo', 'open', null, null, null],
        [1, 'check', 'open', null, null, null],
        [2, 'human_check', 'open', null, null, null],
      ],
    );
    assert.equal(added.rev, 1);
    const [a, b, c] = added.items;
    let summary = store.getBoard(board.project.id).columns[0].cards[0];
    assert.deepEqual(summary.items, { done: 0, total: 3 });
    assert.deepEqual(summary.tags, []);

    let updated = store.updateItem(b.id, { state: 'done', note: 'ran tests  ' }, { actor: 't9' });
    let item = updated.items.find((entry) => entry.id === b.id);
    assert.equal(item.state, 'done');
    assert.equal(item.note, 'ran tests');
    assert.equal(item.done_by, 't9');
    assert.equal(typeof item.done_at, 'number');
    summary = store.getBoard(board.project.id).columns[0].cards[0];
    assert.deepEqual(summary.items, { done: 1, total: 3 });
    let events = updated.events;
    assert.deepEqual(events.at(-1).kind, 'item_done');
    assert.deepEqual(events.at(-1).detail, { item: b.id, text: 'B' });
    assert.equal(events.at(-1).actor, 't9');

    updated = store.updateItem(c.id, { state: 'skipped', note: 'later' }, { actor: 'user' });
    item = updated.items.find((entry) => entry.id === c.id);
    assert.equal(item.state, 'skipped');
    assert.equal(item.note, 'later');
    assert.equal(item.done_by, 'user');
    summary = store.getBoard(board.project.id).columns[0].cards[0];
    assert.deepEqual(summary.items, { done: 2, total: 3 });

    updated = store.updateItem(b.id, { state: 'open' }, { actor: 't9' });
    item = updated.items.find((entry) => entry.id === b.id);
    assert.equal(item.state, 'open');
    assert.equal(item.note, null);
    assert.equal(item.done_by, null);
    assert.equal(item.done_at, null);
    events = updated.events;
    assert.equal(events.at(-1).kind, 'item_reopened');
    assert.deepEqual(events.at(-1).detail, { item: b.id, text: 'B' });

    // Editing text and kind does not change the state or add an event.
    const revBefore = store.getRev();
    updated = store.updateItem(a.id, { text: '  A edited  ', kind: 'todo' });
    assert.equal(updated.items.find((entry) => entry.id === a.id).text, 'A edited');
    assert.equal(store.getRev(), revBefore + 1);
    assert.equal(updated.events.length, events.length);
    assert.equal(updated.rev, 1);

    // Moving renumbers densely and adds no event.
    updated = store.updateItem(c.id, { position: 0 });
    assert.deepEqual(updated.items.map((entry) => [entry.id, entry.position]), [
      [c.id, 0],
      [a.id, 1],
      [b.id, 2],
    ]);
    updated = store.updateItem(a.id, { position: 99 });
    assert.deepEqual(updated.items.map((entry) => [entry.id, entry.position]), [
      [c.id, 0],
      [b.id, 1],
      [a.id, 2],
    ]);
    assert.equal(updated.events.length, events.length);

    // Moving to the place it already has changes nothing.
    const revBeforeNoop = store.getRev();
    store.updateItem(b.id, { position: 1 });
    assert.equal(store.getRev(), revBeforeNoop);

    // Deleting keeps the rest dense and adds no event.
    store.deleteItem(a.id);
    updated = store.getCard(card.id);
    assert.deepEqual(updated.items.map((entry) => [entry.id, entry.position]), [
      [c.id, 0],
      [b.id, 1],
    ]);
    assert.equal(updated.events.length, events.length);
    assert.deepEqual(
      updated.events.map((event) => event.kind),
      ['created', 'item_done', 'item_skipped', 'item_reopened'],
    );
  } finally {
    store.close();
  }
});

test('item limits, refusals, archived rules and validation', () => {
  const store = openStore(':memory:');
  try {
    const board = store.createProject({ name: 'Items' });
    const projectId = board.project.id;
    const todo = board.columns[0].id;
    const card = store.createCard(todo, { title: 'Work' });
    const listMessage = 'Items must be a list of 1 to 50 items, each with a text.';
    const toListCases = [
      undefined,
      [],
      'x',
      {},
      [null],
      [{}],
      [{ text: 5 }],
      Array.from({ length: 51 }, (_, i) => ({ text: `item ${i}` })),
    ];
    for (const items of toListCases) {
      assert.throws(
        () => store.addItems(card.id, { items }),
        (err) => err.code === 'invalid' && err.message === listMessage,
      );
    }
    assert.throws(
      () => store.addItems(card.id, { items: [{ text: 'x', kind: 'wrong' }] }),
      (err) => err.code === 'invalid' && err.message === 'Item kind must be todo, check or human_check.',
    );
    assert.throws(
      () => store.addItems(card.id, { items: [{ text: 'x', extra: 1 }] }),
      (err) => err.code === 'invalid' && /Unknown field/.test(err.message),
    );
    expectCode(() => store.addItems(card.id, { items: [{ text: '' }] }), 'invalid');
    expectCode(() => store.addItems(card.id, { items: [{ text: 'A\nB' }] }), 'invalid');
    assert.throws(
      () => store.addItems(card.id, { items: [{ text: 'a'.repeat(301) }] }),
      (err) => err.code === 'invalid' && err.message === 'Item text must be 1 to 300 characters.',
    );
    expectCode(() => store.addItems(card.id, { items: [{ text: 'ok' }], extra: 1 }), 'invalid');
    assert.equal(store.getCard(card.id).items.length, 0);

    const added = store.addItems(card.id, { items: [{ text: 'a'.repeat(300) }] });
    const item = added.items[0];
    assert.equal(item.text.length, 300);
    expectCode(() => store.updateItem(item.id, {}), 'invalid');
    expectCode(() => store.updateItem(item.id, { extra: 1 }), 'invalid');
    assert.throws(
      () => store.updateItem(item.id, { state: 'wrong' }),
      (err) => err.code === 'invalid' && err.message === 'Item state must be open, done or skipped.',
    );
    assert.throws(
      () => store.updateItem(item.id, { kind: 'wrong' }),
      (err) => err.code === 'invalid' && err.message === 'Item kind must be todo, check or human_check.',
    );
    expectCode(() => store.updateItem(item.id, { position: -1 }), 'invalid');
    expectCode(() => store.updateItem(item.id, { position: '0' }), 'invalid');
    assert.throws(
      () => store.updateItem(99999, { text: 'x' }),
      (err) => err.code === 'not_found' && err.message === 'Item 99999 was not found.',
    );
    assert.throws(
      () => store.deleteItem(99999),
      (err) => err.code === 'not_found' && err.message === 'Item 99999 was not found.',
    );

    // Notes trim only trailing whitespace, store an empty note as null and
    // have a 2000 character limit.
    let noted = store.updateItem(item.id, { state: 'done' }, { actor: 't9' });
    assert.equal(noted.items[0].note, null);
    assert.throws(
      () => store.updateItem(item.id, { note: 'n'.repeat(2001) }),
      (err) => err.code === 'invalid' && err.message === 'Item note can be at most 2000 characters.',
    );
    expectCode(() => store.updateItem(item.id, { note: 5 }), 'invalid');
    noted = store.updateItem(item.id, { note: `${'n'.repeat(2000)}   ` });
    assert.equal(noted.items[0].note.length, 2000);
    assert.equal(noted.items[0].done_by, 't9');
    noted = store.updateItem(item.id, { note: '   ' });
    assert.equal(noted.items[0].note, null);

    // 50 items per card, checked before anything is added.
    const fill = store.createCard(todo, { title: 'Fill' });
    store.addItems(fill.id, {
      items: Array.from({ length: 25 }, (_, i) => ({ text: `a${i}` })),
    });
    assert.throws(
      () => store.addItems(fill.id, {
        items: Array.from({ length: 26 }, (_, i) => ({ text: `b${i}` })),
      }),
      (err) => err.code === 'invalid' && err.message === 'A card can have at most 50 checklist items.',
    );
    assert.equal(store.getCard(fill.id).items.length, 25);
    const full = store.addItems(fill.id, {
      items: Array.from({ length: 25 }, (_, i) => ({ text: `c${i}` })),
    });
    assert.equal(full.items.length, 50);
    assert.throws(
      () => store.addItems(fill.id, { items: [{ text: 'the 51st' }] }),
      (err) => err.code === 'invalid' && err.message === 'A card can have at most 50 checklist items.',
    );

    // Items on a new card are checked before the card is created.
    assert.throws(
      () => store.createCard(todo, { title: 'Bad', items: [{ text: 'ok' }, { text: 5 }] }),
      (err) => err.code === 'invalid' && err.message === listMessage,
    );
    assert.equal(store.getBoard(projectId).columns[0].cards.some((one) => one.title === 'Bad'), false);
    const withItems = store.createCard(todo, {
      title: 'With items',
      items: [{ text: 'one' }, { text: 'two', kind: 'human_check' }],
    });
    assert.deepEqual(withItems.items.map((entry) => entry.text), ['one', 'two']);
    assert.equal(withItems.id, `${projectId}-3`);

    // Item changes are allowed on an archived card, refused in an archived project.
    const archivedCard = store.createCard(todo, { title: 'Archived card' });
    const archivedItem = store.addItems(archivedCard.id, { items: [{ text: 'inside' }] }).items[0];
    store.updateCard(archivedCard.id, { archived: true });
    store.updateItem(archivedItem.id, { state: 'done' }, { actor: 'user' });
    assert.equal(store.getCard(archivedCard.id).items[0].state, 'done');
    store.addItems(archivedCard.id, { items: [{ text: 'more' }] });
    store.deleteItem(archivedItem.id);
    const next = store.createCard(todo, { title: 'Later' });
    const nextItem = store.addItems(next.id, { items: [{ text: 'blocked' }] }).items[0];
    store.updateProject(projectId, { archived: true });
    expectCode(() => store.addItems(next.id, { items: [{ text: 'x' }] }), 'conflict');
    expectCode(() => store.updateItem(nextItem.id, { state: 'done' }), 'conflict');
    expectCode(() => store.deleteItem(nextItem.id), 'conflict');
  } finally {
    store.close();
  }
});

test('card summary items and tags, with needs_verification conditions and decisions', (t) => {
  const dir = tempDir(t);
  const store = openStore(path.join(dir, 'kanban.db'));
  const side = new DatabaseSync(path.join(dir, 'kanban.db'));
  t.after(() => {
    side.close();
    store.close();
  });
  const board = store.createProject({ name: 'Tags' });
  const projectId = board.project.id;
  const todo = board.columns[0].id;

  // An open human check alone is not enough: the card needs an agent.
  const human = store.createCard(todo, {
    title: 'Human',
    items: [{ text: 'Check phone', kind: 'human_check' }],
  });
  assert.deepEqual(store.getCard(human.id).tags, []);
  // Its agent is set directly, with no claimed event.
  side.prepare('UPDATE cards SET agent = ? WHERE id = ?').run('t9', human.id);
  assert.deepEqual(store.getCard(human.id).tags, ['needs_verification']);
  let summary = store.getBoard(projectId).columns[0].cards.find((one) => one.id === human.id);
  assert.deepEqual(summary.tags, ['needs_verification']);
  assert.deepEqual(summary.items, { done: 0, total: 1 });

  // An open todo or check blocks the tag, even for a claimed card.
  const mixed = store.createCard(todo, {
    title: 'Mixed',
    items: [
      { text: 'Do it', kind: 'todo' },
      { text: 'User check', kind: 'human_check' },
    ],
  });
  store.updateCard(mixed.id, { agent: 't9' });
  assert.deepEqual(store.getCard(mixed.id).tags, []);
  store.updateItem(mixed.items[0].id, { state: 'skipped' }, { actor: 't9' });
  assert.deepEqual(store.getCard(mixed.id).tags, ['needs_verification']);
  // The claimed event keeps it after the agent is cleared.
  store.updateCard(mixed.id, { agent: null });
  assert.deepEqual(store.getCard(mixed.id).tags, ['needs_verification']);
  // Closing the human check removes the tag.
  store.updateItem(mixed.items[1].id, { state: 'done', note: 'ok' }, { actor: 'user' });
  assert.deepEqual(store.getCard(mixed.id).tags, []);
  assert.deepEqual(store.getCard(mixed.id).items.length, 2);
  summary = store.getBoard(projectId).columns[0].cards.find((one) => one.id === mixed.id);
  assert.deepEqual(summary.items, { done: 2, total: 2 });

  // A card claimed before schema 7 has no claimed event; its released event
  // still counts as held by an agent.
  const released = store.createCard(todo, {
    title: 'Released',
    items: [{ text: 'Check on the phone', kind: 'human_check' }],
  });
  side.prepare('UPDATE cards SET agent = ? WHERE id = ?').run('t9', released.id);
  store.updateCard(released.id, { agent: null });
  const releasedCard = store.getCard(released.id);
  assert.deepEqual(releasedCard.events.map((event) => event.kind), ['created', 'released']);
  assert.deepEqual(releasedCard.tags, ['needs_verification']);
  summary = store.getBoard(projectId).columns[0].cards.find((one) => one.id === released.id);
  assert.deepEqual(summary.tags, ['needs_verification']);

  const withCheck = store.createCard(todo, {
    title: 'With check',
    items: [
      { text: 'Verify', kind: 'check' },
      { text: 'User', kind: 'human_check' },
    ],
  });
  store.updateCard(withCheck.id, { agent: 't9' });
  assert.deepEqual(store.getCard(withCheck.id).tags, []);
  store.updateItem(withCheck.items[0].id, { state: 'skipped', note: 'later' }, { actor: 't9' });
  assert.deepEqual(store.getCard(withCheck.id).tags, ['needs_verification']);

  // Decision tags open and close with a decision callout, not a note.
  const decide = store.createCard(todo, { title: 'Decide' });
  store.addCallout({ kind: 'note', agent: 't9', title: 'FYI', card: decide.id });
  assert.deepEqual(store.getCard(decide.id).tags, []);
  const decision = store.addCallout({ kind: 'decision', agent: 't9', title: 'Pick one', card: decide.id });
  assert.deepEqual(store.getCard(decide.id).tags, ['decision']);
  summary = store.getBoard(projectId).columns[0].cards.find((one) => one.id === decide.id);
  assert.deepEqual(summary.tags, ['decision']);
  store.updateCallout(decision.id, { closed: true });
  assert.deepEqual(store.getCard(decide.id).tags, []);
  summary = store.getBoard(projectId).columns[0].cards.find((one) => one.id === decide.id);
  assert.deepEqual(summary.tags, []);

  const answered = store.addCallout({ kind: 'decision', agent: 't9', title: 'Pick again', card: decide.id });
  store.updateCallout(answered.id, { answer: 'yes' });
  assert.deepEqual(store.getCard(decide.id).tags, []);

  // Tags come in order: needs_verification, then decision.
  const both = store.createCard(todo, {
    title: 'Both',
    items: [{ text: 'User check', kind: 'human_check' }],
  });
  store.updateCard(both.id, { agent: 't9' });
  store.addCallout({ kind: 'decision', agent: 't9', title: 'Choose', card: both.id });
  assert.deepEqual(store.getCard(both.id).tags, ['needs_verification', 'decision']);
  summary = store.getBoard(projectId).columns[0].cards.find((one) => one.id === both.id);
  assert.deepEqual(summary.tags, ['needs_verification', 'decision']);
});

test('card history writes one event per change and none for a no-op', () => {
  const store = openStore(':memory:');
  try {
    const board = store.createProject({ name: 'History' });
    const [todo, doing, done] = board.columns.map((column) => column.id);
    const card = store.createCard(todo, { title: 'Card' }, { actor: 't9' });
    const history = (id = card.id) => store.getCard(id).events;
    assert.deepEqual(
      history(card.id).map((event) => [event.kind, event.actor, event.detail]),
      [['created', 't9', null]],
    );

    // A patch that changes nothing writes no event and bumps no rev.
    let rev = store.getRev();
    store.updateCard(card.id, { title: 'Card', rev: 1 });
    store.updateCard(card.id, { agent: null });
    store.updateCard(card.id, { priority: null });
    assert.equal(store.getRev(), rev);
    assert.equal(history().length, 1);

    // Title, priority, notes, callouts, features and item edits are not history.
    store.updateCard(card.id, { title: 'Renamed', rev: 1 });
    store.updateCard(card.id, { priority: 'high' });
    store.addNote(card.id, { author: 't9', body: 'Note' });
    store.addCallout({ kind: 'note', agent: 't9', title: 'FYI', card: card.id });
    store.createFeature('HI', { slug: 'one-feature', title: 'One' });
    store.updateCard(card.id, { features: ['one-feature'] });
    let cardNow = store.addItems(card.id, {
      items: [{ text: 'One' }, { text: 'Two' }],
    });
    const [first, second] = cardNow.items;
    rev = store.getRev();
    store.updateItem(first.id, { state: 'open' });
    assert.equal(store.getRev(), rev);
    store.updateItem(first.id, { text: 'One edited', kind: 'check' });
    store.updateItem(first.id, { position: 1 });
    store.updateItem(second.id, { text: 'Two edited' });
    store.deleteItem(second.id);
    assert.equal(history().length, 1);

    // Item state changes write their event with the item number and text.
    store.updateItem(first.id, { state: 'done', note: 'ok' }, { actor: 't9' });
    assert.deepEqual(history().at(-1), {
      ...history().at(-1),
      kind: 'item_done',
      actor: 't9',
      detail: { item: first.id, text: 'One edited' },
    });
    rev = store.getRev();
    store.updateItem(first.id, { state: 'done' });
    assert.equal(store.getRev(), rev);
    assert.equal(history().length, 2);
    store.updateItem(first.id, { state: 'skipped', note: 'skip' }, { actor: 't9' });
    assert.equal(history().at(-1).kind, 'item_skipped');
    store.updateItem(first.id, { state: 'open' }, { actor: 't9' });
    assert.equal(history().at(-1).kind, 'item_reopened');
    assert.deepEqual(history().at(-1).detail, { item: first.id, text: 'One edited' });

    // Agent changes: claimed, released then claimed, released.
    store.updateCard(card.id, { agent: 't9' }, { actor: 'user' });
    assert.deepEqual(
      [history().at(-1).kind, history().at(-1).actor, history().at(-1).detail],
      ['claimed', 'user', { agent: 't9' }],
    );
    store.updateCard(card.id, { agent: 't10' }, { actor: 'user' });
    assert.deepEqual(
      history().slice(-2).map((event) => [event.kind, event.detail]),
      [
        ['released', { agent: 't9' }],
        ['claimed', { agent: 't10' }],
      ],
    );
    store.updateCard(card.id, { agent: null }, { actor: 'user' });
    assert.deepEqual(
      [history().at(-1).kind, history().at(-1).detail],
      ['released', { agent: 't10' }],
    );

    // Archiving with an agent writes released and archived; restoring writes restored.
    store.updateCard(card.id, { agent: 't9' });
    store.updateCard(card.id, { archived: true }, { actor: 'user' });
    assert.deepEqual(
      history().slice(-2).map((event) => event.kind).sort(),
      ['archived', 'released'],
    );
    assert.equal(history().at(-1).actor, 'user');
    store.updateCard(card.id, { archived: false }, { actor: 'user' });
    assert.equal(history().at(-1).kind, 'restored');
    assert.equal(history().at(-1).detail, null);

    // Moving to another column writes moved; moving within one does not.
    store.updateCard(card.id, { agent: null });
    store.moveCard(card.id, { column_id: doing }, { actor: 'user' });
    assert.deepEqual(
      [history().at(-1).kind, history().at(-1).actor, history().at(-1).detail],
      ['moved', 'user', { from: 'To do', to: 'In progress' }],
    );
    const other = store.createCard(doing, { title: 'Other' });
    const countBefore = history().length;
    store.moveCard(card.id, { column_id: doing, position: 1 });
    assert.equal(history().length, countBefore);

    // Deleting a column with move_to writes moved for each of its cards,
    // archived ones included.
    store.updateCard(other.id, { archived: true });
    store.deleteColumn(doing, { moveTo: done, actor: 'user' });
    assert.deepEqual(
      [history().at(-1).kind, history().at(-1).actor, history().at(-1).detail],
      ['moved', 'user', { from: 'In progress', to: 'Done' }],
    );
    assert.deepEqual(
      [history(other.id).at(-1).kind, history(other.id).at(-1).actor, history(other.id).at(-1).detail],
      ['moved', 'user', { from: 'In progress', to: 'Done' }],
    );

    // Default actor is null.
    const noActor = store.createCard(todo, { title: 'No actor' });
    assert.equal(history(noActor.id)[0].kind, 'created');
    assert.equal(history(noActor.id)[0].actor, null);
    store.updateCard(noActor.id, { agent: 't9' });
    assert.equal(history(noActor.id).at(-1).kind, 'claimed');
    assert.equal(history(noActor.id).at(-1).actor, null);
  } finally {
    store.close();
  }
});

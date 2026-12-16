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
  db.prepare("UPDATE meta SET value = '3' WHERE key = 'schema_version'").run();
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

  store = openStore(dbPath);
  assert.equal(store.getBoard('OL').links.length, 1);
  store.close();
  assert.equal(fs.readdirSync(dir).filter((name) => name.startsWith('kanban.db.v1-')).length, 1);
});

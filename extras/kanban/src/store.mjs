import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { KanbanError } from './errors.mjs';
import {
  checkFields,
  isPlainObject,
  invalid,
  projectName,
  projectFolder,
  projectKey,
  columnName,
  cardTitle,
  description as descriptionValue,
  noteBody,
  noteAuthor,
  calloutKind,
  calloutAgent,
  calloutTitle,
  calloutBody,
  calloutAnswer,
  calloutOptions,
  agentValue,
  positionValue,
  revValue,
  booleanValue,
  positiveId,
  PRIORITIES,
  priorityValue,
  linkKind,
  featureSlug,
  featureTitle,
  featureSlugs,
  itemText,
  itemNote,
  itemKind,
  itemState,
  itemsList,
} from './validate.mjs';

const SCHEMA_VERSION = 7;

const MAX_FEATURES_PER_PROJECT = 200;
const MAX_FEATURES_PER_CARD = 10;
const MAX_ITEMS_PER_CARD = 50;
const STALE_MS = 7 * 24 * 60 * 60 * 1000;

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS projects (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  folder      TEXT,
  next_number INTEGER NOT NULL DEFAULT 1,
  archived_at INTEGER,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS columns (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  position   INTEGER NOT NULL,
  done       INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS cards (
  id          TEXT PRIMARY KEY,
  project_id  TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  column_id   INTEGER NOT NULL REFERENCES columns(id),
  position    INTEGER NOT NULL,
  title       TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  agent       TEXT,
  rev         INTEGER NOT NULL DEFAULT 1,
  archived_at INTEGER,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL,
  priority    INTEGER
);
CREATE TABLE IF NOT EXISTS links (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  kind      TEXT NOT NULL,
  from_card TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  to_card   TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  UNIQUE (kind, from_card, to_card)
);
CREATE TABLE IF NOT EXISTS notes (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  card_id    TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  author     TEXT NOT NULL,
  body       TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS callouts (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  kind       TEXT NOT NULL,
  agent      TEXT NOT NULL,
  card_id    TEXT REFERENCES cards(id) ON DELETE SET NULL,
  title      TEXT NOT NULL,
  body       TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  read_at    INTEGER,
  closed_at  INTEGER,
  answer     TEXT,
  options    TEXT,
  multiple   INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS features (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id  TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  slug        TEXT NOT NULL,
  title       TEXT NOT NULL,
  archived_at INTEGER,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL,
  UNIQUE (project_id, slug)
);
CREATE TABLE IF NOT EXISTS card_features (
  card_id    TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  feature_id INTEGER NOT NULL REFERENCES features(id) ON DELETE CASCADE,
  PRIMARY KEY (card_id, feature_id)
);
CREATE TABLE IF NOT EXISTS card_items (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  card_id  TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  kind     TEXT NOT NULL,
  text     TEXT NOT NULL,
  state    TEXT NOT NULL DEFAULT 'open',
  note     TEXT,
  done_by  TEXT,
  done_at  INTEGER
);
CREATE TABLE IF NOT EXISTS card_events (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  card_id    TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL,
  actor      TEXT,
  detail     TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS cards_by_column ON cards(column_id, position);
CREATE INDEX IF NOT EXISTS card_items_by_card ON card_items(card_id, position);
CREATE INDEX IF NOT EXISTS card_events_by_card ON card_events(card_id, id);
CREATE INDEX IF NOT EXISTS notes_by_card ON notes(card_id, id);
CREATE INDEX IF NOT EXISTS links_by_target ON links(to_card);
CREATE INDEX IF NOT EXISTS callouts_by_agent ON callouts(agent, id);
CREATE INDEX IF NOT EXISTS callouts_by_card ON callouts(card_id, id);
CREATE INDEX IF NOT EXISTS card_features_by_feature ON card_features(feature_id);
`;

// Version 1 had no priorities, links or done columns. SCHEMA_SQL makes the
// links table; the columns are added here.
const UPGRADE_TO_2_SQL = `
ALTER TABLE cards ADD COLUMN priority INTEGER;
ALTER TABLE columns ADD COLUMN done INTEGER NOT NULL DEFAULT 0;
UPDATE columns SET done = 1 WHERE LOWER(name) = 'done';
UPDATE meta SET value = '2' WHERE key = 'schema_version';
`;

// Version 3 had callouts without options. Version 4 adds the column.
const UPGRADE_TO_4_SQL = `
ALTER TABLE callouts ADD COLUMN options TEXT;
UPDATE meta SET value = '4' WHERE key = 'schema_version';
`;

// Version 4 had callouts without multiple. Version 5 adds the column.
const UPGRADE_TO_5_SQL = `
ALTER TABLE callouts ADD COLUMN multiple INTEGER NOT NULL DEFAULT 0;
UPDATE meta SET value = '5' WHERE key = 'schema_version';
`;

// Version 5 had no features. SCHEMA_SQL makes the features and card_features
// tables and their index; nothing else changes.
const UPGRADE_TO_6_SQL = `
UPDATE meta SET value = '6' WHERE key = 'schema_version';
`;

// Version 6 had no checklist items or card history. SCHEMA_SQL makes the
// card_items and card_events tables and their indexes; nothing else changes.
const UPGRADE_TO_7_SQL = `
UPDATE meta SET value = '7' WHERE key = 'schema_version';
`;

const CARD_SUMMARY_SELECT = `
  SELECT c.id, c.project_id, c.column_id, c.position, c.title, c.agent, c.rev,
         c.archived_at, c.updated_at, c.description, c.priority,
         (SELECT COUNT(*) FROM notes n WHERE n.card_id = c.id) AS note_count,
         (SELECT COUNT(*) FROM card_items i WHERE i.card_id = c.id) AS item_total,
         (SELECT COUNT(*) FROM card_items i WHERE i.card_id = c.id AND i.state IN ('done', 'skipped')) AS item_done,
         (SELECT COUNT(*) FROM card_items i WHERE i.card_id = c.id AND i.kind = 'human_check' AND i.state = 'open') AS human_check_open,
         (SELECT COUNT(*) FROM card_items i WHERE i.card_id = c.id AND i.kind IN ('todo', 'check') AND i.state = 'open') AS agent_check_open,
         (c.agent IS NOT NULL OR EXISTS (SELECT 1 FROM card_events e WHERE e.card_id = c.id AND e.kind IN ('claimed', 'released'))) AS held_by_agent,
         EXISTS (SELECT 1 FROM callouts cl WHERE cl.card_id = c.id AND cl.kind = 'decision' AND cl.closed_at IS NULL) AS open_decision
  FROM cards c
`;

function now() {
  return Date.now();
}

function projectFromRow(row) {
  return {
    id: row.id,
    name: row.name,
    folder: row.folder,
    archived: row.archived_at !== null,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function columnFromRow(row) {
  return { id: row.id, name: row.name, position: row.position, done: row.done === 1 };
}

function priorityFromRow(row) {
  return row.priority === null ? null : PRIORITIES[row.priority];
}

// A `needs` link reads "from needs to". A `with` link has no direction.
function linkFromRow(row) {
  return { id: row.id, kind: row.kind, from: row.from_card, to: row.to_card };
}

// Whether the links can't be worked through in any order. Cards joined by
// `with` are finished together, so they count as one card.
function hasLoop(links) {
  const parent = new Map();
  const group = (id) => {
    let at = id;
    while (parent.has(at)) at = parent.get(at);
    return at;
  };
  for (const link of links) {
    if (link.kind !== 'with') continue;
    const a = group(link.from);
    const b = group(link.to);
    if (a !== b) parent.set(a, b);
  }
  const needs = new Map();
  for (const link of links) {
    if (link.kind !== 'needs') continue;
    const from = group(link.from);
    if (!needs.has(from)) needs.set(from, []);
    needs.get(from).push(group(link.to));
  }
  const state = new Map();
  const visit = (id) => {
    if (state.get(id) === 'open') return true;
    if (state.get(id) === 'closed') return false;
    state.set(id, 'open');
    if ((needs.get(id) || []).some(visit)) return true;
    state.set(id, 'closed');
    return false;
  };
  return [...needs.keys()].some(visit);
}

function noteFromRow(row) {
  return { id: row.id, author: row.author, body: row.body, created_at: row.created_at };
}

function calloutFromRow(row) {
  return {
    id: row.id,
    kind: row.kind,
    agent: row.agent,
    card: row.card_id,
    title: row.title,
    body: row.body,
    created_at: row.created_at,
    read_at: row.read_at,
    closed_at: row.closed_at,
    answer: row.answer,
    options: row.options === null ? null : JSON.parse(row.options),
    multiple: row.multiple === 1,
  };
}

function itemFromRow(row) {
  return {
    id: row.id,
    position: row.position,
    kind: row.kind,
    text: row.text,
    state: row.state,
    note: row.note,
    done_by: row.done_by,
    done_at: row.done_at,
  };
}

function eventFromRow(row) {
  return {
    id: row.id,
    kind: row.kind,
    actor: row.actor,
    detail: row.detail === null ? null : JSON.parse(row.detail),
    created_at: row.created_at,
  };
}

function tagsFromParts({ humanOpen, agentOpen, held, openDecision }) {
  const tags = [];
  if (humanOpen && !agentOpen && held) tags.push('needs_verification');
  if (openDecision) tags.push('decision');
  return tags;
}

function cardSummaryFromRow(row, features = []) {
  return {
    id: row.id,
    column_id: row.column_id,
    position: row.position,
    title: row.title,
    agent: row.agent,
    rev: row.rev,
    notes: row.note_count,
    archived: row.archived_at !== null,
    updated_at: row.updated_at,
    has_description: row.description.length > 0,
    priority: priorityFromRow(row),
    features,
    items: { done: row.item_done, total: row.item_total },
    tags: tagsFromParts({
      humanOpen: row.human_check_open > 0,
      agentOpen: row.agent_check_open > 0,
      held: Boolean(row.held_by_agent),
      openDecision: Boolean(row.open_decision),
    }),
  };
}

// cards are the feature's unarchived cards in board order, each with
// { id, done, activity }, where activity is its latest updated_at or note.
function featureFromRow(row, cards, at) {
  const open = cards.filter((card) => !card.done).length;
  const lastActivity = cards.length === 0 ? null : Math.max(...cards.map((card) => card.activity));
  let state = 'active';
  if (cards.length === 0) state = 'no_cards';
  else if (open === 0) state = 'nothing_left';
  else if (lastActivity < at - STALE_MS) state = 'stale';
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    archived: row.archived_at !== null,
    state,
    cards: cards.map((card) => card.id),
    open,
    last_activity: lastActivity,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function deriveBaseKey(name) {
  if (!/[A-Za-z]/.test(name)) return 'PP';
  const words = name.trim().split(/\s+/).filter(Boolean);
  const initials = [];
  for (const word of words) {
    const first = [...word].find((ch) => /[A-Za-z0-9]/.test(ch));
    if (first) initials.push(first.toUpperCase());
  }
  let base = initials.join('').replace(/[^A-Z0-9]/g, '');
  if (base && !/^[A-Z]/.test(base)) base = `P${base}`;
  if (base.length < 2) {
    const chars = [...(words[0] || '')]
      .map((ch) => ch.toUpperCase())
      .filter((ch) => /[A-Z0-9]/.test(ch));
    for (const ch of chars.slice(1)) {
      if (base.length >= 2) break;
      base += ch;
    }
    while (base.length < 2) base += 'P';
  }
  return base.slice(0, 6);
}

export function openStore(dbPath) {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  let db;
  let oldVersion = null;
  try {
    db = new DatabaseSync(dbPath);

    const check = db.prepare('PRAGMA quick_check').get();
    const checkResult = check ? Object.values(check)[0] : null;
    if (checkResult !== 'ok') {
      throw new Error(`database check failed: ${checkResult}`);
    }

    const metaTable = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'meta'")
      .get();
    if (metaTable) {
      const versionRow = db.prepare("SELECT value FROM meta WHERE key = 'schema_version'").get();
      if (versionRow) {
        const version = Number(versionRow.value);
        if (!Number.isInteger(version) || version < 1) {
          throw new Error(`unrecognized schema_version "${versionRow.value}"`);
        }
        if (version > SCHEMA_VERSION) {
          throw new Error(
            `schema_version ${version} is newer than this server supports (${SCHEMA_VERSION})`,
          );
        }
        oldVersion = version;
      }
    }

    db.exec('PRAGMA journal_mode = WAL');
    db.exec('PRAGMA foreign_keys = ON');
    db.exec('PRAGMA busy_timeout = 3000');
    if (oldVersion !== null && oldVersion < SCHEMA_VERSION && dbPath !== ':memory:') {
      const copy = `${dbPath}.v${oldVersion}-${now()}`;
      db.prepare('VACUUM INTO ?').run(copy);
      console.log(`Upgrading the kanban database. The old one is kept at ${copy}`);
    }
    db.exec('BEGIN IMMEDIATE');
    try {
      db.exec(SCHEMA_SQL);
      if (oldVersion === 1) db.exec(UPGRADE_TO_2_SQL);
      if (oldVersion === 3) db.exec(UPGRADE_TO_4_SQL);
      if (oldVersion === 3 || oldVersion === 4) db.exec(UPGRADE_TO_5_SQL);
      if (oldVersion >= 3 && oldVersion <= 5) db.exec(UPGRADE_TO_6_SQL);
      if (oldVersion >= 3 && oldVersion <= 6) db.exec(UPGRADE_TO_7_SQL);
      if (oldVersion !== null && oldVersion < SCHEMA_VERSION) {
        db.prepare("UPDATE meta SET value = ? WHERE key = 'schema_version'").run(
          String(SCHEMA_VERSION),
        );
      }
      db.prepare("INSERT OR IGNORE INTO meta (key, value) VALUES ('schema_version', ?)").run(
        String(SCHEMA_VERSION),
      );
      db.prepare("INSERT OR IGNORE INTO meta (key, value) VALUES ('rev', '0')").run();
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  } catch (err) {
    if (db) {
      try {
        db.close();
      } catch {
        // Closing a database that failed to open is best effort.
      }
    }
    throw new Error(`Cannot use kanban database at ${dbPath}: ${err.message}`);
  }

  const listeners = new Set();

  function getRev() {
    return Number(db.prepare("SELECT value FROM meta WHERE key = 'rev'").get().value);
  }

  function bumpRev() {
    const next = getRev() + 1;
    db.prepare("UPDATE meta SET value = ? WHERE key = 'rev'").run(String(next));
    return next;
  }

  function notify(rev) {
    for (const listener of [...listeners]) {
      try {
        listener(rev);
      } catch (err) {
        console.error(err);
      }
    }
  }

  // Runs one mutation in BEGIN IMMEDIATE. The callback returns { value, changed };
  // only a real change bumps the global rev.
  function mutation(fn) {
    db.exec('BEGIN IMMEDIATE');
    let result;
    let rev = null;
    try {
      result = fn();
      if (result.changed !== false) rev = bumpRev();
      db.exec('COMMIT');
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // Ignore rollback errors and report the original failure.
      }
      throw err;
    }
    if (rev !== null) notify(rev);
    return result.value;
  }

  function findProject(id) {
    if (typeof id !== 'string' || id.length === 0) {
      throw new KanbanError('not_found', `Project ${id} was not found.`);
    }
    const row = db.prepare('SELECT * FROM projects WHERE id = ? COLLATE NOCASE').get(id);
    if (!row) throw new KanbanError('not_found', `Project ${id} was not found.`);
    return row;
  }

  function findColumn(id) {
    const row = db
      .prepare(
        `SELECT col.*, p.archived_at AS project_archived_at,
                p.name AS project_name
         FROM columns col
         JOIN projects p ON p.id = col.project_id
         WHERE col.id = ?`,
      )
      .get(id);
    if (!row) throw new KanbanError('not_found', `Column ${id} was not found.`);
    return row;
  }

  function findCard(id) {
    if (typeof id !== 'string' || id.length === 0) {
      throw new KanbanError('not_found', `Card ${id} was not found.`);
    }
    const row = db
      .prepare(
        `SELECT c.*, p.archived_at AS project_archived_at
         FROM cards c
         JOIN projects p ON p.id = c.project_id
         WHERE c.id = ? COLLATE NOCASE`,
      )
      .get(id);
    if (!row) throw new KanbanError('not_found', `Card ${id} was not found.`);
    return row;
  }

  function assertProjectActive(project) {
    if (project.archived_at !== null) {
      throw new KanbanError(
        'conflict',
        `Project ${project.id} is archived. Unarchive it before changing it.`,
      );
    }
  }

  function assertCardProjectActive(card) {
    if (card.project_archived_at !== null) {
      throw new KanbanError(
        'conflict',
        `Project ${card.project_id} is archived. Unarchive it before changing it.`,
      );
    }
  }

  function actorOf(options) {
    return options && options.actor !== undefined ? options.actor : null;
  }

  function insertEvent(cardId, kind, actor, detail, ts) {
    db.prepare(
      'INSERT INTO card_events (card_id, kind, actor, detail, created_at) VALUES (?, ?, ?, ?, ?)',
    ).run(cardId, kind, actor === undefined ? null : actor, detail === null ? null : JSON.stringify(detail), ts);
  }

  function findItem(itemId) {
    if (!Number.isInteger(itemId) || itemId < 1) {
      throw new KanbanError('not_found', `Item ${itemId} was not found.`);
    }
    const row = db
      .prepare(
        `SELECT i.*, c.project_id, p.archived_at AS project_archived_at
         FROM card_items i
         JOIN cards c ON c.id = i.card_id
         JOIN projects p ON p.id = c.project_id
         WHERE i.id = ?`,
      )
      .get(itemId);
    if (!row) throw new KanbanError('not_found', `Item ${itemId} was not found.`);
    return row;
  }

  function assertItemProjectActive(item) {
    if (item.project_archived_at !== null) {
      throw new KanbanError(
        'conflict',
        `Project ${item.project_id} is archived. Unarchive it before changing it.`,
      );
    }
  }

  function cardItemIds(cardId) {
    return db
      .prepare('SELECT id FROM card_items WHERE card_id = ? ORDER BY position, id')
      .all(cardId)
      .map((row) => row.id);
  }

  function setItemPositions(ids) {
    const update = db.prepare('UPDATE card_items SET position = ? WHERE id = ?');
    ids.forEach((id, index) => update.run(index, id));
  }

  function keyTaken(id) {
    return Boolean(db.prepare('SELECT 1 AS found FROM projects WHERE id = ?').get(id));
  }

  function deriveKey(base) {
    if (!keyTaken(base)) return base;
    for (let n = 2; n < 1000000; n += 1) {
      const suffix = String(n);
      const candidate = base.slice(0, 6 - suffix.length) + suffix;
      if (!keyTaken(candidate)) return candidate;
    }
    throw new KanbanError('conflict', 'Could not find a free project key.');
  }

  function projectLinks(projectId) {
    return db
      .prepare(
        `SELECT l.* FROM links l JOIN cards c ON c.id = l.from_card
         WHERE c.project_id = ? ORDER BY l.id`,
      )
      .all(projectId)
      .map(linkFromRow);
  }

  function buildCard(id) {
    const row = db
      .prepare(
        `SELECT c.*, (SELECT COUNT(*) FROM notes n WHERE n.card_id = c.id) AS note_count
         FROM cards c WHERE c.id = ? COLLATE NOCASE`,
      )
      .get(id);
    if (!row) throw new KanbanError('not_found', `Card ${id} was not found.`);
    const notes = db
      .prepare('SELECT id, author, body, created_at FROM notes WHERE card_id = ? ORDER BY id ASC')
      .all(row.id)
      .map(noteFromRow);
    const items = db
      .prepare('SELECT * FROM card_items WHERE card_id = ? ORDER BY position, id')
      .all(row.id)
      .map(itemFromRow);
    const events = db
      .prepare('SELECT * FROM card_events WHERE card_id = ? ORDER BY id ASC')
      .all(row.id)
      .map(eventFromRow);
    const callouts = db
      .prepare('SELECT * FROM callouts WHERE card_id = ? ORDER BY id ASC')
      .all(row.id)
      .map(calloutFromRow);
    const tags = tagsFromParts({
      humanOpen: items.some((item) => item.kind === 'human_check' && item.state === 'open'),
      agentOpen: items.some(
        (item) => (item.kind === 'todo' || item.kind === 'check') && item.state === 'open',
      ),
      held: row.agent !== null || events.some((event) => event.kind === 'claimed' || event.kind === 'released'),
      openDecision: callouts.some((callout) => callout.kind === 'decision' && callout.closed_at === null),
    });
    return {
      id: row.id,
      column_id: row.column_id,
      position: row.position,
      title: row.title,
      agent: row.agent,
      rev: row.rev,
      archived: row.archived_at !== null,
      updated_at: row.updated_at,
      has_description: row.description.length > 0,
      priority: priorityFromRow(row),
      features: cardFeatureSlugs(row.project_id).get(row.id) || [],
      tags,
      project_id: row.project_id,
      description: row.description,
      created_at: row.created_at,
      links: db
        .prepare('SELECT * FROM links WHERE from_card = ? OR to_card = ? ORDER BY id')
        .all(row.id, row.id)
        .map(linkFromRow),
      notes,
      callouts,
      items,
      events,
    };
  }

  // Card id -> slugs of its unarchived features, by slug, for one project.
  function cardFeatureSlugs(projectId) {
    const map = new Map();
    const rows = db
      .prepare(
        `SELECT cf.card_id, f.slug FROM card_features cf
         JOIN features f ON f.id = cf.feature_id
         WHERE f.project_id = ? AND f.archived_at IS NULL
         ORDER BY f.slug`,
      )
      .all(projectId);
    for (const row of rows) {
      if (!map.has(row.card_id)) map.set(row.card_id, []);
      map.get(row.card_id).push(row.slug);
    }
    return map;
  }

  // The project's features, archived or not, with their states worked out.
  function projectFeatures(projectId, archived) {
    const rows = db
      .prepare(
        `SELECT * FROM features WHERE project_id = ? AND archived_at IS ${archived ? 'NOT ' : ''}NULL
         ORDER BY ${archived ? 'updated_at DESC, id ASC' : 'slug'}`,
      )
      .all(projectId);
    if (rows.length === 0) return [];
    const cardsByFeature = new Map();
    const cardRows = db
      .prepare(
        `SELECT cf.feature_id, c.id, c.updated_at, col.done,
                (SELECT MAX(n.created_at) FROM notes n WHERE n.card_id = c.id) AS last_note
         FROM card_features cf
         JOIN cards c ON c.id = cf.card_id
         JOIN columns col ON col.id = c.column_id
         WHERE c.project_id = ? AND c.archived_at IS NULL
         ORDER BY col.position, c.position, c.id`,
      )
      .all(projectId);
    for (const row of cardRows) {
      if (!cardsByFeature.has(row.feature_id)) cardsByFeature.set(row.feature_id, []);
      cardsByFeature.get(row.feature_id).push({
        id: row.id,
        done: row.done === 1,
        activity: Math.max(row.updated_at, row.last_note ?? 0),
      });
    }
    const at = now();
    return rows.map((row) => featureFromRow(row, cardsByFeature.get(row.id) || [], at));
  }

  function buildFeature(featureId) {
    const row = db.prepare('SELECT * FROM features WHERE id = ?').get(featureId);
    const all = projectFeatures(row.project_id, row.archived_at !== null);
    return all.find((feature) => feature.id === row.id);
  }

  function findFeature(featureId) {
    if (!Number.isInteger(featureId) || featureId < 1) {
      throw new KanbanError('not_found', `Feature ${featureId} was not found.`);
    }
    const row = db
      .prepare(
        `SELECT f.*, p.archived_at AS project_archived_at
         FROM features f JOIN projects p ON p.id = f.project_id
         WHERE f.id = ?`,
      )
      .get(featureId);
    if (!row) throw new KanbanError('not_found', `Feature ${featureId} was not found.`);
    return row;
  }

  // Looks up a card's new feature list in its project and returns the
  // feature rows, or refuses it. Changes nothing.
  function resolveCardFeatures(projectId, value) {
    const slugs = featureSlugs(value);
    if (slugs.length > MAX_FEATURES_PER_CARD) {
      invalid(`A card can be in at most ${MAX_FEATURES_PER_CARD} features.`);
    }
    const find = db.prepare('SELECT * FROM features WHERE project_id = ? AND slug = ?');
    return slugs.map((slug) => {
      const row = find.get(projectId, slug);
      if (!row) {
        throw new KanbanError(
          'not_found',
          `Feature ${slug} was not found in project ${projectId}. Create it with create_feature first.`,
        );
      }
      if (row.archived_at !== null) {
        throw new KanbanError(
          'conflict',
          `Feature ${slug} in project ${projectId} is archived. Ask the user to restore it before adding cards to it.`,
        );
      }
      return row;
    });
  }

  function buildBoard(project, includeArchived) {
    const columns = db
      .prepare('SELECT * FROM columns WHERE project_id = ? ORDER BY position, id')
      .all(project.id)
      .map(columnFromRow);
    const cardsByColumn = new Map();
    const cardRows = db
      .prepare(
        `${CARD_SUMMARY_SELECT}
         WHERE c.project_id = ? AND c.archived_at IS NULL
         ORDER BY c.column_id, c.position, c.id`,
      )
      .all(project.id);
    const slugsByCard = cardFeatureSlugs(project.id);
    for (const row of cardRows) {
      const summary = cardSummaryFromRow(row, slugsByCard.get(row.id));
      if (!cardsByColumn.has(summary.column_id)) cardsByColumn.set(summary.column_id, []);
      cardsByColumn.get(summary.column_id).push(summary);
    }
    const board = {
      project: projectFromRow(project),
      columns: columns.map((column) => ({
        ...column,
        cards: cardsByColumn.get(column.id) || [],
      })),
      links: projectLinks(project.id),
      features: projectFeatures(project.id, false),
      rev: getRev(),
    };
    if (includeArchived) {
      const archivedRows = db
        .prepare(
          `${CARD_SUMMARY_SELECT}
           WHERE c.project_id = ? AND c.archived_at IS NOT NULL
           ORDER BY c.updated_at DESC, c.id ASC`,
        )
        .all(project.id);
      board.archived = archivedRows.map((row) => cardSummaryFromRow(row, slugsByCard.get(row.id)));
      board.archived_features = projectFeatures(project.id, true);
    }
    return board;
  }

  function setCardPositions(ids) {
    const update = db.prepare('UPDATE cards SET position = ? WHERE id = ?');
    ids.forEach((id, index) => update.run(index, id));
  }

  function unarchivedCardIds(columnId) {
    return db
      .prepare(
        'SELECT id FROM cards WHERE column_id = ? AND archived_at IS NULL ORDER BY position, id',
      )
      .all(columnId)
      .map((row) => row.id);
  }

  function findCallout(calloutId) {
    if (!Number.isInteger(calloutId) || calloutId < 1) {
      throw new KanbanError('not_found', `Callout ${calloutId} was not found.`);
    }
    const row = db.prepare('SELECT * FROM callouts WHERE id = ?').get(calloutId);
    if (!row) throw new KanbanError('not_found', `Callout ${calloutId} was not found.`);
    return row;
  }

  // A note that can be changed: it exists and its project isn't archived.
  function findNote(noteId) {
    if (!Number.isInteger(noteId) || noteId < 1) {
      throw new KanbanError('not_found', `Note ${noteId} was not found.`);
    }
    const note = db
      .prepare(
        `SELECT n.id, n.author, n.body, n.created_at,
                p.id AS project_id, p.archived_at AS project_archived_at
         FROM notes n
         JOIN cards c ON c.id = n.card_id
         JOIN projects p ON p.id = c.project_id
         WHERE n.id = ?`,
      )
      .get(noteId);
    if (!note) throw new KanbanError('not_found', `Note ${noteId} was not found.`);
    if (note.project_archived_at !== null) {
      throw new KanbanError(
        'conflict',
        `Project ${note.project_id} is archived. Unarchive it before changing it.`,
      );
    }
    return note;
  }

  const store = {
    getRev,

    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    close() {
      listeners.clear();
      db.close();
    },

    listProjects({ archived = false } = {}) {
      const rows = db
        .prepare(
          `SELECT p.*,
                  (SELECT COUNT(*) FROM cards c
                   WHERE c.project_id = p.id AND c.archived_at IS NULL) AS card_count
           FROM projects p
           ${archived ? '' : 'WHERE p.archived_at IS NULL'}
           ORDER BY p.name COLLATE NOCASE, p.id`,
        )
        .all();
      return {
        projects: rows.map((row) => ({ ...projectFromRow(row), cards: row.card_count })),
        rev: getRev(),
      };
    },

    createProject(input) {
      if (!isPlainObject(input)) invalid('Request body must be a JSON object.');
      checkFields(input, ['name', 'key', 'folder'], 'Project');
      if (!('name' in input)) invalid('Project name is required.');
      const name = projectName(input.name);
      const folder = input.folder === undefined ? null : projectFolder(input.folder);
      let newId = null;
      mutation(() => {
        if (input.key !== undefined) {
          const key = projectKey(input.key);
          if (keyTaken(key)) {
            throw new KanbanError('conflict', `Project key ${key} is already taken.`);
          }
          newId = key;
        } else {
          newId = deriveKey(deriveBaseKey(name));
        }
        const ts = now();
        db.prepare(
          `INSERT INTO projects (id, name, folder, next_number, archived_at, created_at, updated_at)
           VALUES (?, ?, ?, 1, NULL, ?, ?)`,
        ).run(newId, name, folder, ts, ts);
        const insertColumn = db.prepare(
          'INSERT INTO columns (project_id, name, position, done) VALUES (?, ?, ?, ?)',
        );
        insertColumn.run(newId, 'To do', 0, 0);
        insertColumn.run(newId, 'In progress', 1, 0);
        insertColumn.run(newId, 'Done', 2, 1);
        return { value: newId, changed: true };
      });
      return buildBoard(findProject(newId), false);
    },

    getBoard(id, { archived = false } = {}) {
      return buildBoard(findProject(id), archived);
    },

    updateProject(id, patch) {
      if (!isPlainObject(patch)) invalid('Request body must be a JSON object.');
      checkFields(patch, ['name', 'folder', 'archived'], 'Project patch');
      if (Object.keys(patch).length === 0) invalid('Project patch cannot be empty.');
      const row = findProject(id);
      const name = 'name' in patch ? projectName(patch.name) : row.name;
      const folder = 'folder' in patch ? projectFolder(patch.folder) : row.folder;
      const archived = 'archived' in patch ? booleanValue(patch.archived, 'archived') : row.archived_at !== null;
      if (row.archived_at !== null && patch.archived !== false) {
        throw new KanbanError(
          'conflict',
          `Project ${row.id} is archived. Unarchive it before changing it.`,
        );
      }
      return mutation(() => {
        const current = findProject(row.id);
        let changed = false;
        if (name !== current.name) changed = true;
        if (folder !== current.folder) changed = true;
        let archivedAt = current.archived_at;
        if (archived !== (current.archived_at !== null)) {
          changed = true;
          archivedAt = archived ? now() : null;
        }
        if (!changed) return { value: projectFromRow(current), changed: false };
        const ts = now();
        db.prepare(
          'UPDATE projects SET name = ?, folder = ?, archived_at = ?, updated_at = ? WHERE id = ?',
        ).run(name, folder, archivedAt, ts, current.id);
        const updated = db.prepare('SELECT * FROM projects WHERE id = ?').get(current.id);
        return { value: projectFromRow(updated), changed: true };
      });
    },

    deleteProject(id) {
      // An archived project can be deleted as it is: nobody should have to
      // bring it back first.
      const row = findProject(id);
      mutation(() => {
        db.prepare(
          'DELETE FROM notes WHERE card_id IN (SELECT id FROM cards WHERE project_id = ?)',
        ).run(row.id);
        db.prepare('DELETE FROM cards WHERE project_id = ?').run(row.id);
        db.prepare('DELETE FROM columns WHERE project_id = ?').run(row.id);
        db.prepare('DELETE FROM projects WHERE id = ?').run(row.id);
        return { value: undefined, changed: true };
      });
    },

    createColumn(projectId, input) {
      if (!isPlainObject(input)) invalid('Request body must be a JSON object.');
      checkFields(input, ['name'], 'Column');
      if (!('name' in input)) invalid('Column name is required.');
      const name = columnName(input.name);
      const project = findProject(projectId);
      assertProjectActive(project);
      return mutation(() => {
        const count = db
          .prepare('SELECT COUNT(*) AS count FROM columns WHERE project_id = ?')
          .get(project.id).count;
        if (count >= 20) invalid('A project can have at most 20 columns.');
        const others = db
          .prepare('SELECT name FROM columns WHERE project_id = ?')
          .all(project.id);
        if (others.some((other) => other.name.toLowerCase() === name.toLowerCase())) {
          throw new KanbanError(
            'conflict',
            `Column "${name}" already exists in project ${project.id}.`,
          );
        }
        const result = db
          .prepare('INSERT INTO columns (project_id, name, position) VALUES (?, ?, ?)')
          .run(project.id, name, count);
        return {
          value: { id: Number(result.lastInsertRowid), name, position: count, done: false },
          changed: true,
        };
      });
    },

    updateColumn(columnId, patch) {
      if (!isPlainObject(patch)) invalid('Request body must be a JSON object.');
      checkFields(patch, ['name', 'position', 'done'], 'Column patch');
      if (Object.keys(patch).length === 0) invalid('Column patch cannot be empty.');
      const column = findColumn(columnId);
      assertProjectActive({
        id: column.project_id,
        archived_at: column.project_archived_at,
      });
      const newName = 'name' in patch ? columnName(patch.name) : column.name;
      const newDone = 'done' in patch ? booleanValue(patch.done, 'done') : column.done === 1;
      const hasPosition = 'position' in patch;
      const newPosition = hasPosition ? positionValue(patch.position) : undefined;
      return mutation(() => {
        const columns = db
          .prepare('SELECT * FROM columns WHERE project_id = ? ORDER BY position, id')
          .all(column.project_id);
        const nameChanged = newName !== column.name;
        if (
          nameChanged &&
          columns.some(
            (other) => other.id !== column.id && other.name.toLowerCase() === newName.toLowerCase(),
          )
        ) {
          throw new KanbanError(
            'conflict',
            `Column "${newName}" already exists in project ${column.project_id}.`,
          );
        }
        let order = columns.map((item) => item.id);
        let orderChanged = false;
        if (hasPosition) {
          const original = order.slice();
          const without = order.filter((item) => item !== column.id);
          const index = Math.min(newPosition, without.length);
          without.splice(index, 0, column.id);
          if (without.some((item, i) => item !== original[i])) {
            order = without;
            orderChanged = true;
          }
        }
        const doneChanged = newDone !== (column.done === 1);
        if (!nameChanged && !orderChanged && !doneChanged) {
          return { value: columnFromRow(column), changed: false };
        }
        if (nameChanged) {
          db.prepare('UPDATE columns SET name = ? WHERE id = ?').run(newName, column.id);
        }
        if (doneChanged) {
          db.prepare('UPDATE columns SET done = ? WHERE id = ?').run(newDone ? 1 : 0, column.id);
        }
        if (orderChanged) {
          const update = db.prepare('UPDATE columns SET position = ? WHERE id = ?');
          order.forEach((item, index) => update.run(index, item));
        }
        const updated = db.prepare('SELECT * FROM columns WHERE id = ?').get(column.id);
        return { value: columnFromRow(updated), changed: true };
      });
    },

    deleteColumn(columnId, options = {}, actorOptions = {}) {
      const column = findColumn(columnId);
      assertProjectActive({
        id: column.project_id,
        archived_at: column.project_archived_at,
      });
      const moveTo = options.moveTo;
      const actor = actorOptions.actor !== undefined ? actorOptions.actor : actorOf(options);
      if (moveTo !== undefined && moveTo !== null) positiveId(moveTo, 'move_to');
      mutation(() => {
        const columns = db
          .prepare('SELECT * FROM columns WHERE project_id = ? ORDER BY position, id')
          .all(column.project_id);
        if (columns.length <= 1) {
          throw new KanbanError(
            'conflict',
            `Project ${column.project_id} must keep at least one column.`,
          );
        }
        const cards = db
          .prepare('SELECT * FROM cards WHERE column_id = ? ORDER BY position, id')
          .all(column.id);
        if (cards.length > 0) {
          if (moveTo === undefined || moveTo === null) {
            throw new KanbanError(
              'conflict',
              `Column "${column.name}" still holds ${cards.length} card${cards.length === 1 ? '' : 's'}. Choose a column to move them to first.`,
            );
          }
          const target = findColumn(moveTo);
          if (target.id === column.id) {
            invalid('The target column must be a different column.');
          }
          if (target.project_id !== column.project_id) {
            invalid(`Column ${target.id} belongs to another project.`);
          }
          const targetActive = unarchivedCardIds(target.id);
          const sourceActive = cards
            .filter((card) => card.archived_at === null)
            .map((card) => card.id);
          const ts = now();
          const moveCardRow = db.prepare(
            'UPDATE cards SET column_id = ?, updated_at = ? WHERE id = ?',
          );
          for (const card of cards) {
            moveCardRow.run(target.id, ts, card.id);
            insertEvent(card.id, 'moved', actor, { from: column.name, to: target.name }, ts);
          }
          setCardPositions([...targetActive, ...sourceActive]);
        }
        db.prepare('DELETE FROM columns WHERE id = ?').run(column.id);
        const remaining = columns.filter((item) => item.id !== column.id);
        const updatePosition = db.prepare('UPDATE columns SET position = ? WHERE id = ?');
        remaining.forEach((item, index) => updatePosition.run(index, item.id));
        return { value: undefined, changed: true };
      });
    },

    createCard(columnId, input, options = {}) {
      if (!isPlainObject(input)) invalid('Request body must be a JSON object.');
      checkFields(input, ['title', 'description', 'position', 'priority', 'items'], 'Card');
      if (!('title' in input)) invalid('Card title is required.');
      const title = cardTitle(input.title);
      const description =
        input.description === undefined ? '' : descriptionValue(input.description);
      const position =
        input.position === undefined ? undefined : positionValue(input.position);
      const priority = input.priority === undefined ? null : priorityValue(input.priority);
      const items = input.items === undefined ? [] : itemsList(input.items);
      const column = findColumn(columnId);
      assertProjectActive({
        id: column.project_id,
        archived_at: column.project_archived_at,
      });
      const actor = actorOf(options);
      return mutation(() => {
        const project = findProject(column.project_id);
        const id = `${project.id}-${project.next_number}`;
        const ts = now();
        const existing = unarchivedCardIds(column.id);
        const index = position === undefined ? existing.length : Math.min(position, existing.length);
        db.prepare(
          `INSERT INTO cards
             (id, project_id, column_id, position, title, description, agent, rev, archived_at, created_at, updated_at, priority)
           VALUES (?, ?, ?, ?, ?, ?, NULL, 1, NULL, ?, ?, ?)`,
        ).run(
          id,
          project.id,
          column.id,
          index,
          title,
          description,
          ts,
          ts,
          priority === null ? null : PRIORITIES.indexOf(priority),
        );
        db.prepare('UPDATE projects SET next_number = next_number + 1 WHERE id = ?').run(project.id);
        insertEvent(id, 'created', actor, null, ts);
        if (items.length > 0) {
          const insertItem = db.prepare(
            `INSERT INTO card_items (card_id, position, kind, text, state, note, done_by, done_at)
             VALUES (?, ?, ?, ?, 'open', NULL, NULL, NULL)`,
          );
          items.forEach((item, itemIndex) => insertItem.run(id, itemIndex, item.kind, item.text));
        }
        existing.splice(index, 0, id);
        setCardPositions(existing);
        return { value: buildCard(id), changed: true };
      });
    },

    getCard(cardId) {
      return buildCard(cardId);
    },

    updateCard(cardId, patch, options = {}) {
      if (!isPlainObject(patch)) invalid('Request body must be a JSON object.');
      checkFields(
        patch,
        ['title', 'description', 'rev', 'agent', 'archived', 'priority', 'features'],
        'Card patch',
      );
      if (Object.keys(patch).length === 0) invalid('Card patch cannot be empty.');
      const row = findCard(cardId);
      assertCardProjectActive(row);
      const hasTitle = 'title' in patch;
      const hasDescription = 'description' in patch;
      const hasRev = 'rev' in patch;
      const hasAgent = 'agent' in patch;
      const hasArchived = 'archived' in patch;
      const newTitle = hasTitle ? cardTitle(patch.title) : row.title;
      const newDescription = hasDescription ? descriptionValue(patch.description) : row.description;
      if (hasRev) revValue(patch.rev);
      const requestedAgent = hasAgent ? agentValue(patch.agent) : undefined;
      const newPriority = 'priority' in patch ? priorityValue(patch.priority) : priorityFromRow(row);
      const requestedArchived = hasArchived ? booleanValue(patch.archived, 'archived') : undefined;
      const hasFeatures = 'features' in patch;
      const newFeatures = hasFeatures ? resolveCardFeatures(row.project_id, patch.features) : null;
      if ((hasTitle || hasDescription) && !hasRev) {
        invalid('Changing a card title or description requires rev.');
      }
      if ((hasTitle || hasDescription) && patch.rev !== row.rev) {
        throw new KanbanError(
          'conflict',
          `Card ${row.id} changed since you read it. Read it again and retry.`,
        );
      }
      return mutation(() => {
        const isArchived = row.archived_at !== null;
        const willBeArchived = hasArchived ? requestedArchived : isArchived;
        if (
          hasAgent &&
          requestedAgent !== null &&
          isArchived &&
          !(hasArchived && requestedArchived === false)
        ) {
          throw new KanbanError(
            'conflict',
            `Card ${row.id} is archived. Unarchive it before setting an agent.`,
          );
        }
        const finalAgent = willBeArchived
          ? null
          : hasAgent
            ? requestedAgent
            : row.agent;
        const titleChanged = newTitle !== row.title;
        const descChanged = newDescription !== row.description;
        const archiveChanged =
          requestedArchived !== undefined && requestedArchived !== isArchived;
        const agentChanged = finalAgent !== row.agent;
        const priorityChanged = newPriority !== priorityFromRow(row);
        let featuresChanged = false;
        if (hasFeatures) {
          const current = db
            .prepare(
              `SELECT cf.feature_id FROM card_features cf
               JOIN features f ON f.id = cf.feature_id
               WHERE cf.card_id = ? AND f.archived_at IS NULL`,
            )
            .all(row.id)
            .map((item) => item.feature_id);
          const wanted = newFeatures.map((feature) => feature.id);
          featuresChanged =
            current.length !== wanted.length || wanted.some((id) => !current.includes(id));
        }
        if (
          !titleChanged &&
          !descChanged &&
          !archiveChanged &&
          !agentChanged &&
          !priorityChanged &&
          !featuresChanged
        ) {
          return { value: buildCard(row.id), changed: false };
        }
        const ts = now();
        if (featuresChanged) {
          // Links to archived features stay, so restoring one brings its cards back.
          db.prepare(
            `DELETE FROM card_features WHERE card_id = ?
             AND feature_id IN (SELECT id FROM features WHERE archived_at IS NULL)`,
          ).run(row.id);
          const insert = db.prepare('INSERT INTO card_features (card_id, feature_id) VALUES (?, ?)');
          for (const feature of newFeatures) insert.run(row.id, feature.id);
        }
        let nextPosition = row.position;
        if (archiveChanged && requestedArchived) {
          const others = db
            .prepare(
              'SELECT id FROM cards WHERE column_id = ? AND archived_at IS NULL AND id <> ? ORDER BY position, id',
            )
            .all(row.column_id, row.id)
            .map((item) => item.id);
          setCardPositions(others);
        } else if (archiveChanged && !requestedArchived) {
          const active = unarchivedCardIds(row.column_id);
          active.push(row.id);
          setCardPositions(active);
          nextPosition = active.length - 1;
        }
        const nextRev = row.rev + (titleChanged || descChanged ? 1 : 0);
        const archivedAt = hasArchived
          ? requestedArchived
            ? (row.archived_at ?? ts)
            : null
          : row.archived_at;
        db.prepare(
          `UPDATE cards
           SET title = ?, description = ?, agent = ?, rev = ?, archived_at = ?,
               position = ?, updated_at = ?, priority = ?
           WHERE id = ?`,
        ).run(
          newTitle,
          newDescription,
          finalAgent,
          nextRev,
          archivedAt,
          nextPosition,
          ts,
          newPriority === null ? null : PRIORITIES.indexOf(newPriority),
          row.id,
        );
        const actor = actorOf(options);
        if (agentChanged) {
          if (row.agent !== null) insertEvent(row.id, 'released', actor, { agent: row.agent }, ts);
          if (finalAgent !== null) insertEvent(row.id, 'claimed', actor, { agent: finalAgent }, ts);
        }
        if (archiveChanged) {
          insertEvent(row.id, requestedArchived ? 'archived' : 'restored', actor, null, ts);
        }
        return { value: buildCard(row.id), changed: true };
      });
    },

    moveCard(cardId, input, options = {}) {
      if (!isPlainObject(input)) invalid('Request body must be a JSON object.');
      checkFields(input, ['column_id', 'position'], 'Move');
      if (!('column_id' in input)) invalid('column_id is required.');
      const columnId = positiveId(input.column_id, 'column_id');
      const position =
        input.position === undefined ? undefined : positionValue(input.position);
      const row = findCard(cardId);
      assertCardProjectActive(row);
      if (row.archived_at !== null) {
        throw new KanbanError(
          'conflict',
          `Card ${row.id} is archived. Unarchive it before moving it.`,
        );
      }
      const target = findColumn(columnId);
      if (target.project_id !== row.project_id) {
        invalid(`Column ${target.id} belongs to another project.`);
      }
      const fromColumn = findColumn(row.column_id);
      const actor = actorOf(options);
      return mutation(() => {
        const source = unarchivedCardIds(row.column_id);
        if (target.id === row.column_id) {
          const original = source.slice();
          const without = source.filter((id) => id !== row.id);
          const index = position === undefined ? without.length : Math.min(position, without.length);
          without.splice(index, 0, row.id);
          if (without.every((id, i) => id === original[i])) {
            return { value: buildCard(row.id), changed: false };
          }
          setCardPositions(without);
          db.prepare('UPDATE cards SET updated_at = ? WHERE id = ?').run(now(), row.id);
          return { value: buildCard(row.id), changed: true };
        }
        const ts = now();
        const targetList = unarchivedCardIds(target.id);
        const newSource = source.filter((id) => id !== row.id);
        setCardPositions(newSource);
        const index = position === undefined ? targetList.length : Math.min(position, targetList.length);
        targetList.splice(index, 0, row.id);
        db.prepare('UPDATE cards SET column_id = ?, updated_at = ? WHERE id = ?').run(
          target.id,
          ts,
          row.id,
        );
        setCardPositions(targetList);
        insertEvent(row.id, 'moved', actor, { from: fromColumn.name, to: target.name }, ts);
        return { value: buildCard(row.id), changed: true };
      });
    },

    deleteCard(cardId) {
      const row = findCard(cardId);
      assertCardProjectActive(row);
      mutation(() => {
        db.prepare('DELETE FROM cards WHERE id = ?').run(row.id);
        const remaining = unarchivedCardIds(row.column_id);
        setCardPositions(remaining);
        return { value: undefined, changed: true };
      });
    },

    addLink(input) {
      if (!isPlainObject(input)) invalid('Request body must be a JSON object.');
      checkFields(input, ['kind', 'from', 'to'], 'Link');
      const kind = linkKind(input.kind);
      const fromCard = findCard(input.from);
      const toCard = findCard(input.to);
      assertCardProjectActive(fromCard);
      if (fromCard.id === toCard.id) invalid('A card cannot be linked to itself.');
      if (fromCard.project_id !== toCard.project_id) {
        invalid('Only cards in the same project can be linked.');
      }
      const archived = [fromCard, toCard].find((card) => card.archived_at !== null);
      if (archived) {
        throw new KanbanError(
          'conflict',
          `Card ${archived.id} is archived. Unarchive it before linking it.`,
        );
      }
      // A `with` link is stored one way round, so the pair can't be added twice.
      const [from, to] =
        kind === 'with' ? [fromCard.id, toCard.id].sort() : [fromCard.id, toCard.id];
      return mutation(() => {
        const links = projectLinks(fromCard.project_id);
        if (links.some((link) => link.kind === kind && link.from === from && link.to === to)) {
          throw new KanbanError('conflict', `${from} and ${to} are already linked that way.`);
        }
        if (hasLoop([...links, { kind, from, to }])) {
          throw new KanbanError(
            'conflict',
            `Linking ${fromCard.id} and ${toCard.id} this way would make cards wait for each other.`,
          );
        }
        const result = db
          .prepare('INSERT INTO links (kind, from_card, to_card) VALUES (?, ?, ?)')
          .run(kind, from, to);
        return { value: { id: Number(result.lastInsertRowid), kind, from, to }, changed: true };
      });
    },

    removeLink(linkId) {
      const link = db.prepare('SELECT * FROM links WHERE id = ?').get(linkId);
      if (!link) throw new KanbanError('not_found', `Link ${linkId} was not found.`);
      assertCardProjectActive(findCard(link.from_card));
      mutation(() => {
        db.prepare('DELETE FROM links WHERE id = ?').run(link.id);
        return { value: undefined, changed: true };
      });
    },

    // Refuses a card feature list the way updateCard would. Changes nothing.
    checkCardFeatures(projectId, value) {
      const project = findProject(projectId);
      return resolveCardFeatures(project.id, value).map((row) => row.slug);
    },

    createFeature(projectId, input) {
      if (!isPlainObject(input)) invalid('Request body must be a JSON object.');
      checkFields(input, ['slug', 'title'], 'Feature');
      if (!('slug' in input)) invalid('Feature slug is required.');
      if (!('title' in input)) invalid('Feature title is required.');
      const slug = featureSlug(input.slug);
      const title = featureTitle(input.title);
      const project = findProject(projectId);
      assertProjectActive(project);
      return mutation(() => {
        const existing = db
          .prepare('SELECT * FROM features WHERE project_id = ? AND slug = ?')
          .get(project.id, slug);
        if (existing && existing.archived_at !== null) {
          throw new KanbanError(
            'conflict',
            `Feature ${slug} already exists in project ${project.id} but is archived. Ask the user to restore it from the board's Features list instead of creating it again.`,
          );
        }
        if (existing) {
          throw new KanbanError('conflict', `Feature ${slug} already exists in project ${project.id}.`);
        }
        const count = db
          .prepare('SELECT COUNT(*) AS count FROM features WHERE project_id = ?')
          .get(project.id).count;
        if (count >= MAX_FEATURES_PER_PROJECT) {
          invalid(`A project can have at most ${MAX_FEATURES_PER_PROJECT} features, archived ones included.`);
        }
        const ts = now();
        const result = db
          .prepare(
            `INSERT INTO features (project_id, slug, title, archived_at, created_at, updated_at)
             VALUES (?, ?, ?, NULL, ?, ?)`,
          )
          .run(project.id, slug, title, ts, ts);
        return { value: buildFeature(Number(result.lastInsertRowid)), changed: true };
      });
    },

    updateFeature(featureId, patch) {
      if (!isPlainObject(patch)) invalid('Request body must be a JSON object.');
      checkFields(patch, ['title', 'archived'], 'Feature patch');
      if (Object.keys(patch).length === 0) invalid('Feature patch cannot be empty.');
      const row = findFeature(featureId);
      const title = 'title' in patch ? featureTitle(patch.title) : row.title;
      const archived =
        'archived' in patch ? booleanValue(patch.archived, 'archived') : row.archived_at !== null;
      assertProjectActive({ id: row.project_id, archived_at: row.project_archived_at });
      return mutation(() => {
        const archiveChanged = archived !== (row.archived_at !== null);
        if (title === row.title && !archiveChanged) {
          return { value: buildFeature(row.id), changed: false };
        }
        const ts = now();
        const archivedAt = archiveChanged ? (archived ? ts : null) : row.archived_at;
        db.prepare('UPDATE features SET title = ?, archived_at = ?, updated_at = ? WHERE id = ?').run(
          title,
          archivedAt,
          ts,
          row.id,
        );
        return { value: buildFeature(row.id), changed: true };
      });
    },

    deleteFeature(featureId) {
      const row = findFeature(featureId);
      assertProjectActive({ id: row.project_id, archived_at: row.project_archived_at });
      mutation(() => {
        db.prepare('DELETE FROM features WHERE id = ?').run(row.id);
        return { value: undefined, changed: true };
      });
    },

    addItems(cardId, input, options = {}) {
      if (!isPlainObject(input)) invalid('Request body must be a JSON object.');
      checkFields(input, ['items'], 'Items');
      const items = itemsList(input.items);
      const row = findCard(cardId);
      assertCardProjectActive(row);
      return mutation(() => {
        const ids = cardItemIds(row.id);
        if (ids.length + items.length > MAX_ITEMS_PER_CARD) {
          invalid(`A card can have at most ${MAX_ITEMS_PER_CARD} checklist items.`);
        }
        const ts = now();
        const insert = db.prepare(
          `INSERT INTO card_items (card_id, position, kind, text, state, note, done_by, done_at)
           VALUES (?, ?, ?, ?, 'open', NULL, NULL, NULL)`,
        );
        items.forEach((item, index) => insert.run(row.id, ids.length + index, item.kind, item.text));
        db.prepare('UPDATE cards SET updated_at = ? WHERE id = ?').run(ts, row.id);
        return { value: buildCard(row.id), changed: true };
      });
    },

    updateItem(itemId, patch, options = {}) {
      if (!isPlainObject(patch)) invalid('Request body must be a JSON object.');
      checkFields(patch, ['text', 'kind', 'state', 'note', 'position'], 'Item patch');
      if (Object.keys(patch).length === 0) invalid('Item patch cannot be empty.');
      const row = findItem(itemId);
      assertItemProjectActive(row);
      const hasText = 'text' in patch;
      const hasKind = 'kind' in patch;
      const hasState = 'state' in patch;
      const hasNote = 'note' in patch;
      const hasPosition = 'position' in patch;
      const newText = hasText ? itemText(patch.text) : row.text;
      const newKind = hasKind ? itemKind(patch.kind) : row.kind;
      const newState = hasState ? itemState(patch.state) : row.state;
      const requestedNote = hasNote ? itemNote(patch.note) : undefined;
      const newPosition = hasPosition ? positionValue(patch.position) : undefined;
      const actor = actorOf(options);
      return mutation(() => {
        const ts = now();
        const stateChanged = newState !== row.state;
        let newNote = hasNote ? requestedNote : row.note;
        let newDoneBy = row.done_by;
        let newDoneAt = row.done_at;
        if (stateChanged) {
          if (newState === 'open') {
            newNote = null;
            newDoneBy = null;
            newDoneAt = null;
          } else {
            newDoneBy = actor;
            newDoneAt = ts;
          }
        }
        const textChanged = newText !== row.text;
        const kindChanged = newKind !== row.kind;
        const noteChanged = newNote !== row.note;
        const doneByChanged = newDoneBy !== row.done_by;
        const doneAtChanged = newDoneAt !== row.done_at;
        let order = null;
        let orderChanged = false;
        let resultingPosition = row.position;
        if (hasPosition) {
          const original = cardItemIds(row.card_id);
          const without = original.filter((id) => id !== row.id);
          const index = Math.min(newPosition, without.length);
          without.splice(index, 0, row.id);
          orderChanged = without.some((id, i) => id !== original[i]);
          if (orderChanged) {
            order = without;
            resultingPosition = index;
          }
        }
        const changed =
          textChanged ||
          kindChanged ||
          noteChanged ||
          stateChanged ||
          doneByChanged ||
          doneAtChanged ||
          orderChanged;
        if (!changed) return { value: buildCard(row.card_id), changed: false };
        db.prepare(
          `UPDATE card_items
           SET text = ?, kind = ?, state = ?, note = ?, done_by = ?, done_at = ?, position = ?
           WHERE id = ?`,
        ).run(newText, newKind, newState, newNote, newDoneBy, newDoneAt, resultingPosition, row.id);
        if (orderChanged) setItemPositions(order);
        db.prepare('UPDATE cards SET updated_at = ? WHERE id = ?').run(ts, row.card_id);
        if (stateChanged) {
          const kind =
            newState === 'done'
              ? 'item_done'
              : newState === 'skipped'
                ? 'item_skipped'
                : 'item_reopened';
          insertEvent(row.card_id, kind, actor, { item: row.id, text: newText }, ts);
        }
        return { value: buildCard(row.card_id), changed: true };
      });
    },

    deleteItem(itemId) {
      const row = findItem(itemId);
      assertItemProjectActive(row);
      mutation(() => {
        const ts = now();
        db.prepare('DELETE FROM card_items WHERE id = ?').run(row.id);
        setItemPositions(cardItemIds(row.card_id));
        db.prepare('UPDATE cards SET updated_at = ? WHERE id = ?').run(ts, row.card_id);
        return { value: undefined, changed: true };
      });
    },

    addNote(cardId, input) {
      if (!isPlainObject(input)) invalid('Request body must be a JSON object.');
      checkFields(input, ['author', 'body'], 'Note');
      if (!('author' in input)) invalid('Note author is required.');
      if (!('body' in input)) invalid('Note body is required.');
      const author = noteAuthor(input.author);
      const body = noteBody(input.body);
      const row = findCard(cardId);
      assertCardProjectActive(row);
      return mutation(() => {
        const ts = now();
        const result = db
          .prepare('INSERT INTO notes (card_id, author, body, created_at) VALUES (?, ?, ?, ?)')
          .run(row.id, author, body, ts);
        return {
          value: { id: Number(result.lastInsertRowid), author, body, created_at: ts },
          changed: true,
        };
      });
    },

    updateNote(noteId, input) {
      if (!isPlainObject(input)) invalid('Request body must be a JSON object.');
      checkFields(input, ['body'], 'Note');
      if (!('body' in input)) invalid('Note body is required.');
      const body = noteBody(input.body);
      const note = findNote(noteId);
      return mutation(() => {
        const changed = body !== note.body;
        if (changed) db.prepare('UPDATE notes SET body = ? WHERE id = ?').run(body, noteId);
        return {
          value: { id: note.id, author: note.author, body, created_at: note.created_at },
          changed,
        };
      });
    },

    deleteNote(noteId) {
      findNote(noteId);
      mutation(() => {
        db.prepare('DELETE FROM notes WHERE id = ?').run(noteId);
        return { value: undefined, changed: true };
      });
    },

    getCallout(calloutId) {
      return calloutFromRow(findCallout(calloutId));
    },

    listCallouts(options = {}) {
      const { agent: filterAgent, card, pending, limit } = options;
      let agent = undefined;
      if (filterAgent !== undefined) agent = calloutAgent(filterAgent);
      let cardId = null;
      if (card !== undefined) {
        if (typeof card !== 'string') invalid('Callout card must be a card id.');
        cardId = findCard(card).id;
      }
      if (pending !== undefined && typeof pending !== 'boolean') {
        invalid('pending must be true or false.');
      }
      if (
        limit !== undefined &&
        (typeof limit !== 'number' || !Number.isInteger(limit) || limit < 1 || limit > 500)
      ) {
        invalid('limit must be an integer from 1 to 500.');
      }
      const conditions = [];
      const params = [];
      if (agent !== undefined) {
        conditions.push('agent = ?');
        params.push(agent);
      }
      if (cardId !== null) {
        conditions.push('card_id = ?');
        params.push(cardId);
      }
      if (pending === true) {
        conditions.push(
          "((kind = 'decision' AND closed_at IS NULL) OR (kind = 'note' AND read_at IS NULL))",
        );
      }
      const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      return db
        .prepare(`SELECT * FROM callouts ${where} ORDER BY id DESC LIMIT ?`)
        .all(...params, limit === undefined ? 100 : limit)
        .map(calloutFromRow);
    },

    addCallout(input) {
      if (!isPlainObject(input)) invalid('Request body must be a JSON object.');
      checkFields(input, ['kind', 'agent', 'title', 'body', 'card', 'options', 'multiple'], 'Callout');
      if (!('kind' in input)) invalid('Callout kind is required.');
      if (!('agent' in input)) invalid('Callout agent is required.');
      if (!('title' in input)) invalid('Callout title is required.');
      const kind = calloutKind(input.kind);
      const agent = calloutAgent(input.agent);
      const title = calloutTitle(input.title);
      const body = input.body === undefined ? '' : calloutBody(input.body);
      let options = null;
      if (input.options !== undefined && input.options !== null) {
        if (kind === 'note') invalid('A note cannot have options. Options are for decisions only.');
        options = calloutOptions(input.options);
      }
      const multiple =
        input.multiple === undefined ? false : booleanValue(input.multiple, 'Callout multiple');
      if (multiple && kind === 'note') {
        invalid('A note cannot allow multiple choices. Multiple is for decisions with options only.');
      }
      if (multiple && options === null) {
        invalid('A decision can allow multiple choices only when it has options.');
      }
      let cardId = null;
      if (input.card !== undefined && input.card !== null) {
        if (typeof input.card !== 'string') invalid('Callout card must be a card id.');
        cardId = findCard(input.card).id;
      }
      return mutation(() => {
        const ts = now();
        const result = db
          .prepare(
            `INSERT INTO callouts
               (kind, agent, card_id, title, body, created_at, read_at, closed_at, answer, options,
                multiple)
             VALUES (?, ?, ?, ?, ?, ?, NULL, NULL, NULL, ?, ?)`,
          )
          .run(
            kind,
            agent,
            cardId,
            title,
            body,
            ts,
            options === null ? null : JSON.stringify(options),
            multiple ? 1 : 0,
          );
        return {
          value: {
            id: Number(result.lastInsertRowid),
            kind,
            agent,
            card: cardId,
            title,
            body,
            created_at: ts,
            read_at: null,
            closed_at: null,
            answer: null,
            options,
            multiple,
          },
          changed: true,
        };
      });
    },

    updateCallout(calloutId, patch) {
      if (!isPlainObject(patch)) invalid('Request body must be a JSON object.');
      checkFields(patch, ['read', 'closed', 'answer'], 'Callout patch');
      if (Object.keys(patch).length === 0) invalid('Callout patch cannot be empty.');
      const row = findCallout(calloutId);
      const hasRead = 'read' in patch;
      const hasClosed = 'closed' in patch;
      const hasAnswer = 'answer' in patch;
      if (hasRead) booleanValue(patch.read, 'read');
      if (hasClosed) {
        const closed = booleanValue(patch.closed, 'closed');
        if (!closed) invalid('closed can only be true.');
      }
      const answer = hasAnswer ? calloutAnswer(patch.answer) : undefined;
      if (row.kind === 'note' && (hasClosed || hasAnswer)) {
        invalid(`Callout ${row.id} is a note. Only decisions can be closed or answered.`);
      }
      if (row.kind === 'decision' && row.closed_at !== null && hasAnswer) {
        throw new KanbanError('conflict', `Callout ${row.id} is already closed.`);
      }
      return mutation(() => {
        const ts = now();
        const closing = (hasClosed && row.closed_at === null) || hasAnswer;
        let readAt = row.read_at;
        let closedAt = row.closed_at;
        let nextAnswer = row.answer;
        let changed = false;
        if (hasRead) {
          if (patch.read && readAt === null) {
            readAt = ts;
            changed = true;
          } else if (!patch.read && readAt !== null) {
            readAt = null;
            changed = true;
          }
        }
        if (closing) {
          if (closedAt === null) {
            closedAt = ts;
            changed = true;
          }
          if (readAt === null) {
            readAt = ts;
            changed = true;
          }
        }
        if (hasAnswer && answer !== nextAnswer) {
          nextAnswer = answer;
          changed = true;
        }
        if (!changed) return { value: calloutFromRow(row), changed: false };
        db.prepare('UPDATE callouts SET read_at = ?, closed_at = ?, answer = ? WHERE id = ?').run(
          readAt,
          closedAt,
          nextAnswer,
          row.id,
        );
        const updated = db.prepare('SELECT * FROM callouts WHERE id = ?').get(row.id);
        return { value: calloutFromRow(updated), changed: true };
      });
    },

    markCalloutsRead(input = {}) {
      if (!isPlainObject(input)) invalid('Request body must be a JSON object.');
      checkFields(input, ['agent'], 'Callout read');
      let agent = undefined;
      if ('agent' in input && input.agent !== undefined) agent = calloutAgent(input.agent);
      return mutation(() => {
        const ts = now();
        const result =
          agent === undefined
            ? db.prepare('UPDATE callouts SET read_at = ? WHERE read_at IS NULL').run(ts)
            : db
                .prepare('UPDATE callouts SET read_at = ? WHERE read_at IS NULL AND agent = ?')
                .run(ts, agent);
        const count = Number(result.changes);
        return { value: count, changed: count > 0 };
      });
    },
  };

  return store;
}

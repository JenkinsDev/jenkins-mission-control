import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { DatabaseSync } from 'node:sqlite';
import { readAnswer, readQuestions } from './question.mjs';

const execFileAsync = promisify(execFile);

const MAX_TEXT = 4000;
const MAX_THINKING = 240;
const MAX_DETAIL = 64 * 1024;
const START_BEFORE = 1_000;
const START_AFTER = 60_000;
const REFRESH_DELAY = 80;

function homeDir() {
  return process.env.HOME || os.homedir();
}

function defaultDbPath() {
  return path.join(homeDir(), '.local/share/opencode/opencode.db');
}

function parseTime(value, fallback = 0) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function clip(value, limit) {
  const text = typeof value === 'string' ? value : '';
  return text.length > limit ? text.slice(0, limit) : text;
}

function oneLine(value, limit = 120) {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  return text.length > limit ? `${text.slice(0, limit - 1)}…` : text;
}

function splitLines(value) {
  if (!value) return [];
  const lines = String(value).split('\n');
  if (lines[lines.length - 1] === '') lines.pop();
  return lines;
}

function lineCount(text) {
  if (typeof text !== 'string' || text.length === 0) return 0;
  return splitLines(text).length;
}

function editLineStats(oldText, newText) {
  const a = splitLines(oldText);
  const b = splitLines(newText);
  let prefix = 0;
  while (prefix < a.length && prefix < b.length && a[prefix] === b[prefix]) prefix++;
  let suffix = 0;
  while (
    suffix < a.length - prefix &&
    suffix < b.length - prefix &&
    a[a.length - 1 - suffix] === b[b.length - 1 - suffix]
  ) {
    suffix++;
  }
  return { added: b.length - prefix - suffix, removed: a.length - prefix - suffix };
}

function toolStats(name, input, state) {
  const lower = String(name || '').toLowerCase();
  if (lower === 'edit') {
    const files = state?.metadata?.files;
    if (Array.isArray(files) && files.length > 0 && files.every((file) => typeof file?.additions === 'number' && typeof file?.deletions === 'number')) {
      let added = 0;
      let removed = 0;
      for (const file of files) {
        added += file.additions;
        removed += file.deletions;
      }
      return { added, removed };
    }
    const filediff = state?.metadata?.filediff;
    if (typeof filediff?.additions === 'number' && typeof filediff?.deletions === 'number') {
      return { added: filediff.additions, removed: filediff.deletions };
    }
    if (typeof input?.oldString === 'string' && typeof input?.newString === 'string') {
      return editLineStats(input.oldString, input.newString);
    }
    return null;
  }
  if (lower === 'write') {
    if (state?.metadata?.exists === false && typeof input?.content === 'string') {
      return { added: lineCount(input.content), removed: 0 };
    }
  }
  return null;
}

function parseHcMessage(text) {
  const match = /^<hc\b[^>]*\bfrom=(["'])(.*?)\1[^>]*>/.exec(text);
  if (!match) return null;
  let body = text.slice(match[0].length);
  const closing = /<\/hc>\s*$/.exec(body);
  if (closing) body = body.slice(0, closing.index);
  return { from: match[2], text: body.trim() };
}

function baseItem(id, at, kind, text) {
  const item = { id, at, kind };
  if (text !== undefined) item.text = text;
  item.clipped = false;
  return item;
}

function listItem(item) {
  const out = { id: item.id, at: item.at, kind: item.kind };
  if (item.text !== undefined) {
    const limit = item.kind === 'thinking' ? MAX_THINKING : MAX_TEXT;
    const clipped = item.text.length > limit;
    out.text = clipped ? item.text.slice(0, limit) : item.text;
    out.clipped = clipped;
  } else {
    out.clipped = false;
  }
  if (item.tool) {
    out.tool = { name: item.tool.name, title: item.tool.title, status: item.tool.status };
    if (typeof item.tool.added === 'number') out.tool.added = item.tool.added;
    if (typeof item.tool.removed === 'number') out.tool.removed = item.tool.removed;
  }
  if (item.question) out.question = item.question;
  if (item.from !== undefined) out.from = item.from;
  if (item.images) out.images = item.images;
  return out;
}

function fullItem(item) {
  const out = listItem(item);
  out.clipped = false;
  if (item.text !== undefined) out.text = item.text;
  if (item.tool) {
    out.tool = { ...out.tool };
    if (item.tool.detail && Object.keys(item.tool.detail).length > 0) {
      const detail = {};
      for (const [key, value] of Object.entries(item.tool.detail)) {
        if (typeof value === 'string' && value.length > 0) detail[key] = clip(value, MAX_DETAIL);
      }
      if (Object.keys(detail).length > 0) out.tool.detail = detail;
    }
  }
  return out;
}

function parseJson(text, fallback = {}) {
  if (typeof text !== 'string') return fallback;
  try {
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === 'object' ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function errorText(error) {
  if (!error) return '';
  if (typeof error === 'string') return error;
  if (typeof error !== 'object') return String(error);
  return (
    error.data?.message ||
    error.message ||
    error.name ||
    error.type ||
    JSON.stringify(error)
  );
}

function outputText(state) {
  if (!state || typeof state !== 'object') return '';
  if (state.error) return errorText(state.error);
  if (typeof state.metadata?.output === 'string') return state.metadata.output;
  const content = state.content;
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((block) => {
        if (typeof block === 'string') return block;
        if (block && typeof block.text === 'string') return block.text;
        if (block && typeof block.content === 'string') return block.content;
        return '';
      })
      .filter(Boolean)
      .join('\n');
  }
  if (typeof state.output === 'string') return state.output;
  return '';
}

function diffFromFiles(files) {
  if (!Array.isArray(files)) return '';
  return files
    .map((file) => (typeof file?.patch === 'string' ? file.patch : ''))
    .filter(Boolean)
    .join('\n');
}

function simpleEditDiff(file, oldText, newText) {
  if (typeof oldText !== 'string' && typeof newText !== 'string') return '';
  const oldLines = String(oldText ?? '').split('\n');
  const newLines = String(newText ?? '').split('\n');
  const target = file || 'file';
  return [
    `--- a/${target}`,
    `+++ b/${target}`,
    `@@ -1,${oldLines.length} +1,${newLines.length} @@`,
    ...oldLines.map((line) => `-${line}`),
    ...newLines.map((line) => `+${line}`),
  ].join('\n');
}

function addFileDiff(file, content) {
  const lines = String(content ?? '').split('\n');
  const target = file || 'file';
  return [
    '--- /dev/null',
    `+++ b/${target}`,
    `@@ -0,0 +1,${lines.length} @@`,
    ...lines.map((line) => `+${line}`),
  ].join('\n');
}

function toolDiff(name, input, state) {
  const fromFiles = diffFromFiles(state?.metadata?.files);
  if (fromFiles) return fromFiles;
  if (typeof state?.metadata?.diff === 'string' && state.metadata.diff) return state.metadata.diff;
  if (typeof state?.metadata?.patch === 'string' && state.metadata.patch) return state.metadata.patch;
  if (typeof state?.metadata?.filediff?.patch === 'string' && state.metadata.filediff.patch) return state.metadata.filediff.patch;
  const lower = String(name || '').toLowerCase();
  const file = input?.path || input?.filePath || input?.file || '';
  if (lower === 'edit') return simpleEditDiff(file, input?.oldString, input?.newString);
  if (lower === 'write') return addFileDiff(file, input?.content);
  return '';
}

function toolStatus(status) {
  const value = String(status ?? '').toLowerCase();
  if (value === 'error' || value === 'failed' || value === 'failure') return 'error';
  if (value === 'completed' || value === 'complete' || value === 'ok' || value === 'success') return 'ok';
  return 'running';
}

function toolView(name, state) {
  const input = state?.input && typeof state.input === 'object' ? state.input : {};
  const lower = String(name || '').toLowerCase();
  const file = input.path || input.filePath || input.file || '';
  const base = file ? path.basename(String(file)) : '';
  const command = Array.isArray(input.command) ? input.command.join(' ') : input.command;
  let title;
  if (lower === 'shell' || lower === 'bash') {
    if (typeof input.description === 'string' && input.description.trim()) title = oneLine(input.description, 120);
    else title = typeof command === 'string' && command ? `Ran ${oneLine(command)}` : 'Ran command';
  } else if (lower === 'read') {
    title = base ? `Read ${base}` : 'Read a file';
  } else if (lower === 'edit') {
    title = base ? `Edited ${base}` : 'Edited a file';
  } else if (lower === 'write') {
    title = base ? `Wrote ${base}` : 'Wrote a file';
  } else if (lower === 'grep') {
    title = input.pattern ? `Searched ${oneLine(input.pattern, 80)}` : 'Searched files';
  } else if (lower === 'glob') {
    title = input.pattern ? `Listed ${oneLine(input.pattern, 80)}` : 'Listed files';
  } else if (lower === 'execute') {
    title = 'Ran code';
  } else if (lower === 'webfetch' || lower === 'fetch') {
    title = input.url ? `Fetched ${oneLine(input.url, 80)}` : 'Fetched a page';
  } else if (lower === 'websearch') {
    title = input.query ? `Searched web for ${oneLine(input.query, 80)}` : 'Searched the web';
  } else if (lower === 'task') {
    title = `Started ${oneLine(input.description || input.subagent_type || 'subagent', 80)}`;
  } else if (lower === 'todowrite' || lower === 'todo') {
    title = 'Updated todos';
  } else if (lower === 'question') {
    title = 'Asked a question';
  } else {
    title = `Called ${oneLine(name || 'tool', 60)}`;
  }
  const detail = {};
  if (lower === 'shell' || lower === 'bash') {
    if (typeof command === 'string' && command) detail.input = command;
    else if (Object.keys(input).length > 0) detail.input = JSON.stringify(input);
  } else if (Object.keys(input).length > 0) {
    detail.input = JSON.stringify(input);
  }
  const output = outputText(state);
  if (output) detail.output = output;
  const diff = toolDiff(name, input, state);
  if (diff) detail.diff = diff;
  const tool = {
    name: name || 'tool',
    title,
    status: toolStatus(state?.status),
    detail,
  };
  const stats = toolStats(name, input, state);
  if (stats) {
    tool.added = stats.added;
    tool.removed = stats.removed;
  }
  return tool;
}

function messageUserItem(message, data) {
  const text = typeof data.text === 'string' ? data.text : '';
  const images = Array.isArray(data.files) ? data.files.length : 0;
  if (!text && images === 0) return null;
  const tag = parseHcMessage(text);
  const item = baseItem(`oc:m:${message.mid}`, parseTime(data.time?.created ?? message.mtime, message.mtime), tag ? 'agent' : 'user', tag ? tag.text : text);
  if (images > 0) item.images = images;
  if (tag) item.from = tag.from;
  return item;
}

function noticeItem(id, at, error) {
  const text = errorText(error);
  if (!text) return null;
  return baseItem(id, at, 'notice', `Error: ${text}`);
}

function partItem(id, at, partData) {
  if (!partData || typeof partData !== 'object') return null;
  const type = partData.type;
  if (type === 'reasoning') {
    const text = typeof partData.text === 'string' ? partData.text : '';
    if (!text) return null;
    return baseItem(id, parseTime(partData.time?.created ?? at, at), 'thinking', text);
  }
  if (type === 'text') {
    const text = typeof partData.text === 'string' ? partData.text : '';
    if (!text) return null;
    return baseItem(id, parseTime(partData.time?.created ?? at, at), 'assistant', text);
  }
  if (type === 'tool') {
    const question = partData.name === 'question' ? readQuestions(partData.state?.input) : null;
    if (question) {
      const given = partData.state?.metadata?.answers;
      question.questions.forEach((prompt, index) => {
        const value = Array.isArray(given) ? given[index] : undefined;
        if (value?.length > 0) question.answers[prompt.id] = readAnswer(value, prompt);
      });
      const item = baseItem(id, parseTime(partData.time?.created ?? at, at), 'question');
      item.question = question;
      return item;
    }
    const item = baseItem(id, parseTime(partData.time?.created ?? at, at), 'tool');
    item.tool = toolView(partData.name, partData.state);
    return item;
  }
  if (type === 'patch') {
    const files = Array.isArray(partData.files) ? partData.files : [];
    const diff = files
      .map((file) => (typeof file === 'string' ? file : file?.patch || file?.diff || ''))
      .filter(Boolean)
      .join('\n');
    const names = files
      .map((file) => path.basename(String(typeof file === 'string' ? file : file?.file || file?.path || '')))
      .filter(Boolean);
    const title = names.length === 0 ? 'Edited files' : names.length <= 2 ? `Edited ${names.join(', ')}` : `Edited ${names[0]}, ${names[1]} +${names.length - 2}`;
    const item = baseItem(id, at, 'tool');
    item.tool = { name: 'patch', title, status: 'ok', detail: diff ? { diff } : {} };
    return item;
  }
  return null;
}

function buildItems(rows) {
  const messages = [];
  for (const row of rows) {
    let current = messages[messages.length - 1];
    if (!current || current.mid !== row.mid) {
      current = {
        mid: row.mid,
        mtype: row.mtype,
        mtime: row.mtime,
        mdata: row.mdata,
        parts: [],
      };
      messages.push(current);
    }
    if (row.pord !== null && row.pord !== undefined) {
      current.parts.push({
        ordinal: row.pord,
        type: row.ptype,
        callId: row.pcall,
        time: row.ptime,
        data: row.pdata,
      });
    }
  }

  const items = [];
  for (const message of messages) {
    const data = parseJson(message.mdata, {});
    if (message.mtype === 'user') {
      const item = messageUserItem(message, data);
      if (item) items.push(item);
      continue;
    }
    if (message.mtype === 'assistant') {
      const created = parseTime(data.time?.created ?? message.mtime, message.mtime);
      const partList = message.parts.length > 0
        ? message.parts.map((part) => ({
            key: part.ordinal,
            data: parseJson(part.data, {}),
            at: part.time ?? created,
          }))
        : (Array.isArray(data.content) ? data.content : []).map((part, index) => ({
            key: index,
            data: part,
            at: part?.time?.created ?? created,
          }));
      for (const part of partList) {
        const item = partItem(`oc:p:${message.mid}:${part.key}`, part.at, part.data);
        if (item) items.push(item);
      }
      if (data.error) {
        const notice = noticeItem(`oc:err:${message.mid}`, parseTime(data.time?.completed ?? created, created), data.error);
        if (notice) items.push(notice);
      }
      continue;
    }
    if (message.mtype === 'idle') {
      if (data.outcome === 'failed' || data.error) {
        const notice = noticeItem(`oc:err:${message.mid}`, parseTime(data.time?.created ?? message.mtime, message.mtime), data.error || { message: data.outcome || 'failed' });
        if (notice) items.push(notice);
      }
      continue;
    }
    // system and synthetic messages are internal context.
  }
  return items;
}

async function processStartTime(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return null;
  try {
    const { stdout } = await execFileAsync('ps', ['-p', String(pid), '-o', 'lstart='], { timeout: 1500 });
    const time = Date.parse(stdout.trim());
    return Number.isFinite(time) ? time : null;
  } catch {
    return null;
  }
}

function parseTerminalTitle(title) {
  if (typeof title !== 'string') return null;
  let text = title.trim();
  if (!text) return null;
  text = text.replace(/^[^\p{L}\p{N}]+/u, '').replace(/^OC\s*\|\s*/, '').trim();
  if (!text) return null;
  const cut = /(?:…|\.\.\.)$/.test(text);
  if (cut) text = text.replace(/(?:…|\.\.\.)$/, '').trimEnd();
  return text ? { text, cut } : null;
}

function titleMatches(sessionTitle, wanted) {
  if (typeof sessionTitle !== 'string') return false;
  const title = sessionTitle.trim();
  if (!wanted.cut) return title === wanted.text;
  return title.startsWith(wanted.text);
}

export async function matchOpencode({ terminal, pid, cwd, title, startedAt, dbPath: dbPathOption } = {}) {
  const givenPid = pid ?? terminal?.pid;
  const start = Number.isFinite(startedAt)
    ? startedAt
    : Number.isFinite(terminal?.startedAt)
      ? terminal.startedAt
      : await processStartTime(givenPid);
  if (!Number.isFinite(start) || typeof cwd !== 'string' || cwd.length === 0) return null;
  const dbPath = dbPathOption || defaultDbPath();
  if (!fs.existsSync(dbPath)) return null;
  let db;
  try {
    db = new DatabaseSync(dbPath, { readOnly: true });
    const cwdValues = [...new Set([cwd, path.resolve(cwd)])];
    const placeholders = cwdValues.map(() => '?').join(', ');
    const rows = db.prepare(`
      SELECT id, directory, title, time_created, time_updated
      FROM session_v2
      WHERE directory IN (${placeholders})
        AND parent_id IS NULL
        AND (time_created >= ? OR time_updated > ?)
      ORDER BY time_created ASC
    `).all(...cwdValues, start - START_BEFORE, start);

    if (rows.length === 0) return null;
    const wantedTitle = parseTerminalTitle(title);
    let matches;
    if (wantedTitle) {
      matches = rows.filter((row) => titleMatches(row.title, wantedTitle));
    } else {
      matches = rows.filter(
        (row) =>
          row.time_created >= start - START_BEFORE &&
          row.time_created <= start + START_AFTER,
      );
    }
    if (matches.length !== 1) return null;
    const chosen = matches[0];
    return {
      program: 'opencode',
      sessionId: chosen.id,
      cwd: chosen.directory || cwd,
      path: dbPath,
      db: dbPath,
    };
  } catch {
    return null;
  } finally {
    try {
      db?.close();
    } catch {
      // Ignore close errors for read-only handles.
    }
  }
}

export async function openOpencode(source, { onItems, dbPath: dbPathOption } = {}) {
  const dbPath = typeof source === 'string'
    ? dbPathOption || defaultDbPath()
    : source?.db || source?.path || dbPathOption || defaultDbPath();
  const sessionId = typeof source === 'string' ? source : source?.sessionId;
  if (typeof sessionId !== 'string' || sessionId.length === 0) throw new Error('OpenCode source needs a session id');

  const db = new DatabaseSync(dbPath, { readOnly: true });
  const selectRows = db.prepare(`
    SELECT m.id AS mid, m.type AS mtype, m.seq AS seq,
           m.time_created AS mtime, m.data AS mdata,
           p.ordinal AS pord, p.type AS ptype, p.call_id AS pcall,
           p.time_created AS ptime, p.data AS pdata
    FROM session_message m
    LEFT JOIN session_part p
      ON p.message_id = m.id AND p.session_id = m.session_id
    WHERE m.session_id = ?
    ORDER BY m.seq ASC, p.ordinal ASC
  `);

  let items = [];
  let order = [];
  let byId = new Map();

  function load() {
    return buildItems(selectRows.all(sessionId));
  }

  function applyLoaded(next) {
    const previous = byId;
    const changed = [];
    const nextById = new Map();
    const nextOrder = [];
    for (const item of next) {
      nextById.set(item.id, item);
      nextOrder.push(item.id);
      const old = previous.get(item.id);
      if (!old || JSON.stringify(old) !== JSON.stringify(item)) changed.push(listItem(item));
    }
    items = next;
    order = nextOrder;
    byId = nextById;
    if (onItems && changed.length > 0) onItems(changed);
  }

  const initial = load();
  const initialMap = new Map();
  const initialOrder = [];
  for (const item of initial) {
    initialMap.set(item.id, item);
    initialOrder.push(item.id);
  }
  items = initial;
  order = initialOrder;
  byId = initialMap;

  const directory = path.dirname(dbPath);
  const base = path.basename(dbPath);
  let closed = false;
  let timer = null;
  let refreshing = false;
  let dirty = false;
  let catchUp = null;

  function scheduleRefresh() {
    if (closed) return;
    dirty = true;
    if (timer || refreshing) return;
    timer = setTimeout(() => {
      timer = null;
      refresh();
    }, REFRESH_DELAY);
  }

  function refresh() {
    if (closed) return;
    if (refreshing) {
      dirty = true;
      return;
    }
    refreshing = true;
    dirty = false;
    try {
      applyLoaded(load());
    } catch {
      scheduleRefresh();
    } finally {
      refreshing = false;
      if (dirty && !closed) scheduleRefresh();
    }
  }

  const watchers = [];
  function watch(target, filter) {
    try {
      const watcher = fs.watch(target, (_event, filename) => {
        if (closed) return;
        if (!filter || filter(filename == null ? '' : String(filename))) scheduleRefresh();
      });
      watcher.on('error', () => {});
      watchers.push(watcher);
    } catch {
      // The directory watcher still covers file creation.
    }
  }
  watch(directory, (name) => name === '' || name === base || name.startsWith(`${base}-`));
  watch(dbPath);
  watch(`${dbPath}-wal`);
  // File watchers can miss a write made in the same turn they were set up.
  catchUp = setTimeout(() => {
    catchUp = null;
    if (closed) return;
    dirty = true;
    refresh();
  }, REFRESH_DELAY);

  return {
    async latest(limit = 60) {
      const size = Math.max(1, Number(limit) || 60);
      const ids = order.slice(Math.max(0, order.length - size));
      return { items: ids.map((id) => listItem(byId.get(id))), more: order.length > ids.length };
    },
    async older(id, limit = 60) {
      const size = Math.max(1, Number(limit) || 60);
      const index = order.indexOf(id);
      if (index === -1) return { items: [], more: false };
      const start = Math.max(0, index - size);
      const ids = order.slice(start, index);
      return { items: ids.map((itemId) => listItem(byId.get(itemId))), more: start > 0 };
    },
    async item(id) {
      const found = byId.get(id);
      return found ? fullItem(found) : null;
    },
    close() {
      closed = true;
      if (timer) clearTimeout(timer);
      if (catchUp) clearTimeout(catchUp);
      timer = null;
      catchUp = null;
      for (const watcher of watchers) {
        try {
          watcher.close();
        } catch {
          // Ignore watcher close errors.
        }
      }
      try {
        db.close();
      } catch {
        // Ignore close errors.
      }
    },
  };
}

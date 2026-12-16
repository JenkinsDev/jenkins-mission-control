import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';
import { followJsonl } from './follow.mjs';
import { readQuestions } from './question.mjs';

const execFileAsync = promisify(execFile);

const MAX_TEXT = 4000;
const MAX_THINKING = 240;
const MAX_DETAIL = 64 * 1024;
const TAIL_BYTES = 512 * 1024;
const START_BEFORE = 2_000;
const START_AFTER = 30_000;

function homeDir() {
  return process.env.HOME || os.homedir();
}

function defaultSessionsDir() {
  return path.join(homeDir(), '.codex', 'sessions');
}

function parseTime(value, fallback = 0) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function clip(value, limit) {
  const text = typeof value === 'string' ? value : '';
  return text.length > limit ? text.slice(0, limit) : text;
}

function hashId(...parts) {
  return createHash('sha1').update(parts.join('\0')).digest('hex').slice(0, 16);
}

function oneLine(value, limit = 120) {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  return text.length > limit ? `${text.slice(0, limit - 1)}…` : text;
}

function lineCount(text) {
  if (typeof text !== 'string' || text.length === 0) return 0;
  const lines = text.split('\n');
  if (lines[lines.length - 1] === '') lines.pop();
  return lines.length;
}

function diffStats(text) {
  let added = 0;
  let removed = 0;
  for (const line of String(text ?? '').split('\n')) {
    if (line.startsWith('+++') || line.startsWith('---') || line.startsWith('@@')) continue;
    if (line.startsWith('+')) added++;
    else if (line.startsWith('-')) removed++;
  }
  return { added, removed };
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
  if (item.question) out.question = { ...item.question, answers: { ...item.question.answers } };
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

function contentText(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  const parts = [];
  for (const block of content) {
    if (typeof block === 'string') {
      parts.push(block);
    } else if (block && typeof block === 'object') {
      if (typeof block.text === 'string') parts.push(block.text);
      else if (typeof block.content === 'string') parts.push(block.content);
    }
  }
  return parts.join('\n');
}

function imageCount(content) {
  if (!Array.isArray(content)) return 0;
  let count = 0;
  for (const block of content) {
    if (block && typeof block.type === 'string' && block.type.includes('image')) count++;
  }
  return count;
}

function parseArgs(input) {
  if (input && typeof input === 'object') return input;
  if (typeof input !== 'string') return null;
  try {
    const parsed = JSON.parse(input);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function editedTitle(files) {
  const names = files.map((file) => path.basename(String(file))).filter(Boolean);
  if (names.length === 0) return 'Edited files';
  if (names.length <= 2) return `Edited ${names.join(', ')}`;
  return `Edited ${names[0]}, ${names[1]} +${names.length - 2}`;
}

function patchFiles(input) {
  const files = [];
  const re = /^\*\*\* (?:Add|Update|Delete) File:\s*(.+)$/gm;
  let match;
  while ((match = re.exec(input)) !== null) files.push(match[1].trim());
  const move = /^\*\*\* Move to:\s*(.+)$/gm;
  while ((match = move.exec(input)) !== null) files.push(match[1].trim());
  return [...new Set(files)];
}

function patchToDiff(input) {
  if (typeof input !== 'string') return '';
  if (!input.includes('*** Begin Patch')) return input;
  const lines = input.split('\n');
  const out = [];
  let current = null;
  let sawHunk = false;
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    const header = /^\*\*\* (Add|Update|Delete) File:\s*(.+)$/.exec(line);
    if (header) {
      current = header[2].trim();
      const mode = header[1];
      out.push(`--- ${mode === 'Add' ? '/dev/null' : `a/${current}`}`);
      out.push(`+++ ${mode === 'Delete' ? '/dev/null' : `b/${current}`}`);
      sawHunk = false;
      continue;
    }
    const move = /^\*\*\* Move to:\s*(.+)$/.exec(line);
    if (move) {
      out.push(`rename from ${path.basename(current || '')}`);
      out.push(`rename to ${move[1].trim()}`);
      continue;
    }
    if (line.startsWith('***')) continue;
    if (line.startsWith('@@')) {
      out.push(line);
      sawHunk = true;
      continue;
    }
    if (!current) continue;
    if (line.startsWith('+') || line.startsWith('-') || line.startsWith(' ')) {
      out.push(line);
    } else if (line.length > 0) {
      out.push(`+${line}`);
    }
  }
  if (!sawHunk && out.length === 0) return input;
  return out.join('\n');
}

function toolStatus(value) {
  const status = String(value ?? '').toLowerCase();
  if (status === 'error' || status === 'failed' || status === 'failure') return 'error';
  if (status === 'completed' || status === 'complete' || status === 'ok' || status === 'success') return 'ok';
  return 'running';
}

function callDetails(name, rawInput, isCustom) {
  const parsed = isCustom ? null : parseArgs(rawInput);
  const lower = String(name || '').toLowerCase();
  const detail = { input: typeof rawInput === 'string' ? rawInput : '' };
  let title;
  let diff = '';

  if (lower === 'apply_patch' || (typeof rawInput === 'string' && rawInput.trimStart().startsWith('*** Begin Patch'))) {
    let patch = typeof rawInput === 'string' ? rawInput : '';
    const args = parseArgs(rawInput);
    if (args && typeof args.input === 'string') patch = args.input;
    else if (args && typeof args.patch === 'string') patch = args.patch;
    const files = patchFiles(patch);
    title = editedTitle(files);
    diff = patchToDiff(patch);
    if (diff) detail.diff = diff;
    const stats = diffStats(patch);
    return { title, detail, added: stats.added, removed: stats.removed };
  }

  if (!isCustom && (lower === 'shell' || lower === 'shell_command' || lower === 'exec_command' || lower === 'local_shell' || lower === 'local_shell_call')) {
    let command = parsed?.command ?? parsed?.cmd ?? parsed?.action?.command;
    if (Array.isArray(command)) command = command.join(' ');
    if (typeof command === 'string') {
      title = `Ran ${oneLine(command)}`;
      detail.input = command;
    } else {
      title = 'Ran command';
    }
    return { title, detail };
  }

  if (isCustom && lower === 'exec' && typeof rawInput === 'string') {
    const match =
      /(?:cmd|command)\s*:\s*(["'`])([\s\S]*?)\1/.exec(rawInput) ??
      /\(\s*(`)([\s\S]*?)`/.exec(rawInput);
    const tool = /tools\.mcp__(\w+?)__(\w+)/.exec(rawInput);
    if (match) title = `Ran ${oneLine(match[2])}`;
    else if (tool) title = oneLine(`${tool[1].slice(0, 1).toUpperCase()}${words(tool[1]).slice(1)}: ${words(tool[2])}`, 80);
    else title = 'Ran code';
    return { title, detail };
  }

  if (lower === 'wait' || lower === 'sleep') {
    title = lower === 'wait' ? 'Waited' : 'Slept';
    return { title, detail };
  }

  if (lower === 'js' && parsed && typeof parsed.title === 'string') {
    title = `Ran ${oneLine(parsed.title)}`;
    return { title, detail };
  }

  title = `Called ${oneLine(name || 'tool', 60)}`;
  return { title, detail };
}

// Calls that can contain the commands and tools Codex reports separately.
const CELLS = new Set(['exec', 'shell', 'shell_command', 'exec_command', 'local_shell', 'local_shell_call', 'apply_patch']);

function shellCommand(command) {
  if (!Array.isArray(command)) return typeof command === 'string' ? command : '';
  const [, flag, script] = command;
  return command.length === 3 && /^-\w*c$/.test(flag) ? script : command.join(' ');
}

/** Drops leading exports, variables, `set` and `cd`, which hide what a command does. */
function withoutSetup(command) {
  const setup = /^\s*(?:(?:export\s+)?\w+=(?:"[^"]*"|'[^']*'|[^\s;&"'$(]*)|set\s+[-+]\w+(?:\s+\w+)?|cd\s+(?:"[^"]*"|[^\s;&]+))\s*(?:;|&&|\n)\s*/;
  let rest = command;
  while (setup.test(rest)) rest = rest.replace(setup, '');
  return rest.trim() ? rest : command;
}

function commandTitle(command, parsed) {
  const steps = Array.isArray(parsed) ? parsed : [];
  const all = (type) => steps.length > 0 && steps.every((step) => step?.type === type);
  if (all('read')) {
    const names = [...new Set(steps.map((step) => step.name || path.basename(step.path || '')).filter(Boolean))];
    if (names.length > 0) return oneLine(`Read ${names.slice(0, 2).join(', ')}${names.length > 2 ? ` +${names.length - 2}` : ''}`);
  }
  if (all('search') && steps[0].query) {
    return oneLine(`Searched for ${steps[0].query}${steps[0].path ? ` in ${steps[0].path}` : ''}`);
  }
  if (all('list_files')) return oneLine(steps[0].path ? `Listed files in ${steps[0].path}` : 'Listed files');
  return `Ran ${oneLine(withoutSetup(command)) || 'command'}`;
}

function words(name) {
  return String(name ?? '').replace(/^mcp__/, '').replace(/[_-]+/g, ' ').trim();
}

function asText(value) {
  if (value === undefined || value === null) return '';
  return typeof value === 'string' ? value : JSON.stringify(value, null, 2);
}

/** Turns one finished piece of work into a tool, or null when it isn't one. */
function innerTool(item) {
  if (item.type === 'CommandExecution') {
    const command = shellCommand(item.command);
    const failed = toolStatus(item.status) === 'error' || (item.exit_code ?? 0) !== 0;
    return {
      name: 'command',
      title: commandTitle(command, item.parsed_cmd),
      status: failed ? 'error' : 'ok',
      detail: { input: command, output: item.aggregated_output ?? '' },
    };
  }
  if (item.type === 'McpToolCall') {
    const server = words(item.server);
    const output = contentText(item.result?.content) || asText(item.error?.message ?? item.error);
    return {
      name: `${item.server}.${item.tool}`,
      title: oneLine(`${server.slice(0, 1).toUpperCase()}${server.slice(1)}: ${words(item.tool)}`, 80),
      status: toolStatus(item.status) === 'error' || item.result?.isError ? 'error' : 'ok',
      detail: { input: asText(item.arguments), output },
    };
  }
  if (item.type === 'FileChange') {
    const { diff, files } = changedFilesDiff(item.changes);
    const tool = {
      name: 'apply_patch',
      title: editedTitle(files),
      status: toolStatus(item.status),
      detail: diff ? { diff } : {},
    };
    if (diff) Object.assign(tool, diffStats(diff));
    const output = [item.stdout, item.stderr].filter(Boolean).join('\n');
    if (output) tool.detail.output = output;
    return tool;
  }
  if (item.type === 'Extension' && item.kind === 'web.search') {
    const opened = item.action?.url;
    const results = Array.isArray(item.results) ? item.results : [];
    return {
      name: 'web_search',
      title: oneLine(opened ? `Opened ${String(opened).replace(/^https?:\/\//, '')}` : `Searched the web for ${item.query ?? ''}`),
      status: 'ok',
      detail: {
        input: asText(opened ?? item.query),
        output: results.map((hit) => [hit.title, hit.url, hit.snippet].filter(Boolean).join('\n')).join('\n\n'),
      },
    };
  }
  if (item.type === 'ImageView') {
    const file = String(item.path ?? '').replace(/^file:\/\//, '');
    return { name: 'view_image', title: oneLine(`Looked at ${path.basename(file)}`), status: 'ok', detail: { input: file } };
  }
  return null;
}

const REPLY = /^<send_user_message_question_reply>\s*([\s\S]*?)\s*<\/send_user_message_question_reply>\s*$/;

/** An answer given in Codex's own question form: [{call, index, answer}], or null. */
function questionReply(text) {
  const match = REPLY.exec(text.trim());
  if (!match) return null;
  try {
    return JSON.parse(match[1]).map((entry) => {
      let call = null;
      let index = 0;
      try {
        [, call, index] = JSON.parse(entry.questionItemId);
      } catch {
        // Older or newer id: the answer still shows as a message.
      }
      return { call, index, answer: String(entry.answer ?? '') };
    });
  } catch {
    return null;
  }
}

function changedFilesDiff(changes) {
  if (!changes || typeof changes !== 'object') return { diff: '', files: [] };
  const files = [];
  const parts = [];
  for (const [file, change] of Object.entries(changes)) {
    files.push(file);
    const diff = typeof change?.unified_diff === 'string' ? change.unified_diff : '';
    if (diff) {
      if (/^(---|\+\+\+)/m.test(diff)) parts.push(diff);
      else parts.push(`--- a/${file}\n+++ b/${file}\n${diff}`);
    }
  }
  return { diff: parts.join('\n'), files };
}

async function findNewline(handle, from, size) {
  let position = from;
  const chunk = Buffer.alloc(64 * 1024);
  while (position < size) {
    const length = Math.min(chunk.length, size - position);
    const { bytesRead } = await handle.read(chunk, 0, length, position);
    if (bytesRead === 0) return -1;
    const index = chunk.subarray(0, bytesRead).indexOf(0x0a);
    if (index !== -1) return position + index;
    position += bytesRead;
  }
  return -1;
}

async function readLines(handle, start, end) {
  const length = Math.max(0, end - start);
  if (length === 0) return { records: [], completeEnd: start };
  const buffer = Buffer.alloc(length);
  const { bytesRead } = await handle.read(buffer, 0, length, start);
  const records = [];
  let position = 0;
  let completeEnd = start;
  while (true) {
    const newline = buffer.indexOf(0x0a, position);
    if (newline === -1 || newline >= bytesRead) break;
    const line = buffer.subarray(position, newline).toString('utf8').trim();
    const offset = start + position;
    completeEnd = start + newline + 1;
    position = newline + 1;
    if (!line) continue;
    try {
      records.push({ record: JSON.parse(line), offset });
    } catch {
      // Skip bad lines, like followJsonl.
    }
  }
  return { records, completeEnd };
}

async function readInitialTail(handle, size) {
  let window = Math.min(size, TAIL_BYTES);
  let start = 0;
  if (size > 0) {
    while (true) {
      start = Math.max(0, size - window);
      if (start === 0) break;
      const newline = await findNewline(handle, start, size);
      if (newline !== -1) {
        start = newline + 1;
        break;
      }
      window *= 2;
    }
  }
  const { records, completeEnd } = await readLines(handle, start, size);
  return { start, records, completeEnd };
}

async function findEarlierStart(handle, currentStart) {
  if (currentStart <= 0) return 0;
  let probe = Math.max(0, currentStart - TAIL_BYTES);
  while (probe > 0) {
    const buffer = Buffer.alloc(currentStart - probe);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, probe);
    const end = Math.min(bytesRead, Math.max(0, currentStart - probe - 1));
    const newline = buffer.subarray(0, end).lastIndexOf(0x0a);
    if (newline !== -1) return probe + newline + 1;
    probe = Math.max(0, probe - TAIL_BYTES);
  }
  return 0;
}

async function firstLine(file) {
  const handle = await fsp.open(file, 'r');
  try {
    const buffer = Buffer.alloc(256 * 1024);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    const text = buffer.subarray(0, bytesRead).toString('utf8');
    const newline = text.indexOf('\n');
    if (newline === -1 && bytesRead === buffer.length) return null;
    const line = (newline === -1 ? text : text.slice(0, newline)).trim();
    if (!line) return null;
    try {
      return JSON.parse(line);
    } catch {
      return null;
    }
  } finally {
    await handle.close().catch(() => {});
  }
}

function normalisePath(value) {
  if (typeof value !== 'string' || value.length === 0) return '';
  return path.resolve(value);
}

async function processPids(rootPid) {
  try {
    const { stdout } = await execFileAsync('ps', ['-axo', 'pid=,ppid='], { timeout: 2000 });
    const children = new Map();
    for (const line of stdout.split('\n')) {
      const [pidText, ppidText] = line.trim().split(/\s+/);
      const pid = Number(pidText);
      const ppid = Number(ppidText);
      if (!Number.isInteger(pid) || !Number.isInteger(ppid)) continue;
      if (!children.has(ppid)) children.set(ppid, []);
      children.get(ppid).push(pid);
    }
    const seen = new Set();
    const queue = [rootPid];
    while (queue.length > 0) {
      const pid = queue.shift();
      if (!Number.isInteger(pid) || seen.has(pid)) continue;
      seen.add(pid);
      for (const child of children.get(pid) || []) queue.push(child);
    }
    return [...seen];
  } catch {
    return [rootPid];
  }
}

/** The files a process has open, from Linux's /proc. Null where that doesn't exist. */
async function procFiles(pid, procDir) {
  const folder = path.join(procDir, String(pid), 'fd');
  let names;
  try {
    names = await fsp.readdir(folder);
  } catch {
    return null;
  }
  const files = await Promise.all(
    names.map((name) => fsp.readlink(path.join(folder, name)).catch(() => '')),
  );
  return files.filter(Boolean);
}

async function openSessionHandles(pid, sessionsDir, procDir) {
  if (!Number.isInteger(pid) || pid <= 0) return [];
  const root = await fsp.realpath(sessionsDir).catch(() => path.resolve(sessionsDir));
  const pids = await processPids(pid);
  const fromProc = await Promise.all(pids.map((one) => procFiles(one, procDir)));
  if (fromProc.some(Boolean)) {
    const files = fromProc.flatMap((list) => list ?? []);
    return [...new Set(files)].filter(
      (file) => file.startsWith(root + path.sep) && file.endsWith('.jsonl'),
    );
  }
  const found = new Set();
  for (let index = 0; index < pids.length; index += 32) {
    const batch = pids.slice(index, index + 32).join(',');
    let stdout = '';
    try {
      ({ stdout } = await execFileAsync('lsof', ['-nP', '-p', batch, '-Fn'], { timeout: 2500 }));
    } catch (error) {
      // lsof exits non-zero when one pid in the batch has gone away.
      if (typeof error?.stdout === 'string') stdout = error.stdout;
    }
    for (const line of stdout.split('\n')) {
      if (!line.startsWith('n')) continue;
      const file = line.slice(1).replace(/\\x20/g, ' ');
      const resolved = path.resolve(file);
      if (resolved.startsWith(root + path.sep) && resolved.endsWith('.jsonl')) {
        found.add(resolved);
      }
    }
  }
  return [...found];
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

function isSubagent(meta) {
  if (!meta) return false;
  if (typeof meta.thread_source === 'string' && meta.thread_source !== 'user') return true;
  if (meta.source && typeof meta.source === 'object' && meta.source.subagent) return true;
  return false;
}

/** The dated folders around a time, which is how Codex files its sessions. */
function dayFolders(root, time) {
  const day = new Date(time);
  return [-1, 0, 1].map((delta) => {
    const date = new Date(day.getFullYear(), day.getMonth(), day.getDate() + delta);
    return path.join(
      root,
      String(date.getFullYear()),
      String(date.getMonth() + 1).padStart(2, '0'),
      String(date.getDate()).padStart(2, '0'),
    );
  });
}

/** "[ ! ] Action Required | name | folder" in pieces. */
function titleParts(title) {
  if (typeof title !== 'string') return [];
  return title.split(' | ').map((part) => part.trim()).filter(Boolean);
}

/**
 * Whether a conversation belongs to the terminal: the same folder, or the folder
 * named last in the title. Codex can work in another folder than it was started in.
 */
function sameFolder(metaCwd, wantedCwd, parts) {
  const folder = normalisePath(metaCwd);
  if (!folder) return false;
  return folder === wantedCwd || (parts.length > 1 && path.basename(folder) === parts.at(-1));
}

/**
 * Finds the conversation by its name. Codex puts the name in the terminal's title
 * as "name | folder" and keeps every name in session_index.jsonl. This covers a
 * Codex whose background server holds the files, and a resumed conversation.
 */
async function findSessionByTitle(title, cwd, root) {
  const parts = titleParts(title);
  if (parts.length === 0) return null;
  const wantedCwd = normalisePath(cwd);
  let text;
  try {
    text = await fsp.readFile(path.join(path.dirname(root), 'session_index.jsonl'), 'utf8');
  } catch {
    return null;
  }
  const names = new Map();
  for (const line of text.split('\n')) {
    try {
      const entry = JSON.parse(line);
      if (entry?.id) names.set(entry.id, entry.thread_name);
    } catch {
      // A line still being written.
    }
  }
  const found = [];
  for (const [id, name] of names) {
    if (!name || !` | ${parts.join(' | ')} | `.includes(` | ${name} | `)) continue;
    // The id starts with the time the conversation was made.
    const made = Number.parseInt(String(id).replaceAll('-', '').slice(0, 12), 16);
    if (!Number.isFinite(made)) continue;
    for (const dir of dayFolders(root, made)) {
      const names = await fsp.readdir(dir).catch(() => []);
      const file = names.find((entry) => entry.endsWith(`${id}.jsonl`));
      if (!file) continue;
      const first = await firstLine(path.join(dir, file)).catch(() => null);
      const meta = first?.type === 'session_meta' ? first.payload : null;
      if (meta && !isSubagent(meta) && sameFolder(meta.cwd, wantedCwd, parts)) {
        found.push({ path: path.join(dir, file), sessionId: meta.session_id || meta.id || null });
      }
      break;
    }
  }
  return found.length === 1 ? found[0] : null;
}

async function findSessionByMeta(cwd, startedAt, root, title) {
  const wantedCwd = normalisePath(cwd);
  const parts = titleParts(title);
  if (!wantedCwd || !Number.isFinite(startedAt)) return null;
  const candidates = [];
  for (const dir of dayFolders(root, startedAt)) {
    let names;
    try {
      names = await fsp.readdir(dir);
    } catch {
      continue;
    }
    for (const name of names) {
      if (!name.endsWith('.jsonl')) continue;
      const file = path.join(dir, name);
      let first;
      try {
        first = await firstLine(file);
      } catch {
        continue;
      }
      if (!first || first.type !== 'session_meta' || !first.payload) continue;
      const meta = first.payload;
      if (!sameFolder(meta.cwd, wantedCwd, parts)) continue;
      if (isSubagent(meta)) continue;
      const start = parseTime(meta.timestamp ?? first.timestamp, NaN);
      if (!Number.isFinite(start)) continue;
      if (start < startedAt - START_BEFORE || start > startedAt + START_AFTER) continue;
      candidates.push({ path: file, sessionId: meta.session_id || meta.id || null, start });
    }
  }
  if (candidates.length !== 1) return null;
  const [candidate] = candidates;
  return { type: 'codex', path: candidate.path, sessionId: candidate.sessionId };
}

export async function matchCodex({
  terminal,
  pid,
  cwd,
  title,
  startedAt,
  sessionsDir = defaultSessionsDir(),
  procDir = '/proc',
} = {}) {
  const givenPid = pid ?? terminal?.pid;
  const rawPid = Number.isInteger(givenPid) ? givenPid : Number(givenPid);
  const numericPid = Number.isInteger(rawPid) && rawPid > 0 ? rawPid : null;
  const handles = await openSessionHandles(numericPid, sessionsDir, procDir);
  // Codex also keeps the sessions of its own helpers open, such as the guardian
  // that reviews commands. The conversation is the one that isn't a helper's.
  const own = [];
  for (const file of handles) {
    let meta = null;
    try {
      const first = await firstLine(file);
      if (first?.type === 'session_meta') meta = first.payload;
    } catch {
      // The open handle is enough to identify the file.
    }
    if (isSubagent(meta)) continue;
    const written = await fsp.stat(file).then((stat) => stat.mtimeMs, () => 0);
    own.push({ file, meta, written });
  }
  if (own.length > 0) {
    // A new conversation in the same Codex can leave the old file open.
    const { file, meta } = own.sort((a, b) => b.written - a.written)[0];
    return {
      program: 'codex',
      sessionId: meta?.session_id || meta?.id || null,
      cwd: meta?.cwd ?? cwd ?? '',
      path: file,
      pid: numericPid,
    };
  }

  const given = startedAt ?? terminal?.startedAt;
  const start = Number.isFinite(given) ? given : await processStartTime(numericPid);
  const found =
    (await findSessionByTitle(title, cwd, sessionsDir)) ??
    (await findSessionByMeta(cwd, start, sessionsDir, title));
  if (!found) return null;
  return {
    program: 'codex',
    sessionId: found.sessionId,
    cwd,
    path: found.path,
    pid: numericPid,
  };
}

function createState(onItems) {
  const items = new Map();
  const order = [];
  const calls = new Map();
  // Calls that may hold other work, newest last: {id, input, taken, done}.
  const cells = [];
  // Ids work had while its call was out of view, to the ids it has now.
  const aliases = new Map();
  const questions = new Map();
  let lastRole = null;
  let lastText = '';
  let suppress = false;

  function emit(itemsToSend) {
    if (suppress) return;
    if (onItems && itemsToSend.length > 0) onItems(itemsToSend.map(listItem));
  }

  function emitItem(item) {
    emit([item]);
  }

  function addItem(item, emitNow = true) {
    items.set(item.id, item);
    order.push(item.id);
    if (emitNow) emitItem(item);
  }

  function replaceItem(item, emitNow = true) {
    items.set(item.id, item);
    if (emitNow) emitItem(item);
  }

  function resetDedupe() {
    lastRole = null;
    lastText = '';
  }

  function addMessage(kind, text, at, id) {
    if (!text && kind !== 'user') return;
    if (lastRole === kind && lastText === text) return;
    const item = baseItem(id, at, kind, text);
    addItem(item);
    lastRole = kind;
    lastText = text;
  }

  function addNotice(text, at, id) {
    resetDedupe();
    addItem(baseItem(id, at, 'notice', text));
  }

  function addToolCall(name, rawInput, at, callId, id, isCustom, status = 'running') {
    resetDedupe();
    const { title, detail, added, removed } = callDetails(name, rawInput, isCustom);
    const item = baseItem(id, at, 'tool');
    item.tool = { name: name || 'tool', title, status, detail };
    if (typeof added === 'number') item.tool.added = added;
    if (typeof removed === 'number') item.tool.removed = removed;
    addItem(item);
    if (callId) calls.set(callId, id);
    if (CELLS.has(String(name).toLowerCase())) {
      cells.push({ id, input: oneLine(rawInput, Infinity), taken: false, done: false });
    }
    return item;
  }

  // Codex reports each command and tool inside an exec call on its own. The first
  // one takes over the call's row, and the rest get rows of their own.
  function addInner(work, at) {
    const tool = innerTool(work);
    if (!tool) return;
    resetDedupe();
    const id = `codex:item:${work.id}`;
    const key = oneLine(tool.detail.input ?? '', 60).replace(/…$/, '');
    const own = calls.get(work.id);
    const cell =
      cells.find((entry) => entry.id === own) ??
      cells.find((entry) => !entry.taken && key.length > 5 && entry.input.includes(key)) ??
      cells.findLast((entry) => !entry.taken && !entry.done);
    if (cell) {
      cell.taken = true;
      aliases.set(id, cell.id);
      replaceItem({ ...items.get(cell.id), tool });
      return;
    }
    const item = baseItem(id, at, 'tool');
    item.tool = tool;
    addItem(item);
  }

  function addQuestion(payload, input, at, id) {
    const question = readQuestions(input);
    if (!question) return false;
    resetDedupe();
    // An async question is answered by the next message. The other kind waits in the terminal.
    if (payload.name === 'request_user_input_async') question.reply = 'message';
    const item = baseItem(id, at, 'question');
    item.question = question;
    addItem(item);
    questions.set(payload.call_id, id);
    return true;
  }

  function answer(id, values) {
    const item = items.get(id);
    if (!item || Object.keys(values).length === 0) return;
    replaceItem({
      ...item,
      question: { ...item.question, answers: { ...item.question.answers, ...values } },
    });
  }

  /** Marks questions answered by a message. Returns the text to show for it. */
  function takeAnswers(text) {
    const replies = questionReply(text);
    if (replies) {
      for (const { call, index, answer: value } of replies) {
        const id = questions.get(call);
        const prompt = items.get(id)?.question.questions[index];
        if (prompt) answer(id, { [prompt.id]: value });
      }
      return replies.map((reply) => reply.answer).join('\n');
    }
    // Newest first, so an answer such as "Yes" goes to the latest question that offers it.
    for (const id of [...questions.values()].reverse()) {
      const { questions: prompts, answers } = items.get(id).question;
      if (Object.keys(answers).length > 0) continue;
      const values = {};
      for (const prompt of prompts) {
        // The phone sends the option itself, or each question with its answer below it.
        const said = prompts.length === 1 ? text.trim() : null;
        const picked = prompt.options.find(
          ({ label }) => label && (said === label || text.includes(`${prompt.text}\n${label}`)),
        );
        if (picked) values[prompt.id] = picked.label;
      }
      answer(id, values);
      if (prompts.length === 1 && values[prompts[0].id] === text.trim()) break;
    }
    return text;
  }

  function addToolOutput(callId, output, at) {
    if (questions.has(callId)) {
      const given = parseArgs(output)?.answers;
      const values = {};
      for (const [key, value] of Object.entries(given ?? {})) values[key] = value?.answers ?? value;
      answer(questions.get(callId), values);
      return;
    }
    const id = calls.get(callId);
    if (!id) return;
    const item = items.get(id);
    if (!item) return;
    const cell = cells.find((entry) => entry.id === id);
    if (cell) cell.done = true;
    // The work that took over this row brought its own output and result.
    if (cell?.taken) return;
    item.tool = {
      ...item.tool,
      status: item.tool.status === 'error' || /^Script (failed|errored)/.test(output) ? 'error' : 'ok',
      detail: { ...item.tool.detail, output },
    };
    if (at && !item.at) item.at = at;
    replaceItem(item);
  }

  function responseItem(record, offset, at) {
    const payload = record.payload;
    if (!payload || typeof payload !== 'object') return;
    const type = payload.type;
    const fallbackId = (prefix, explicit) => {
      if (typeof explicit === 'string' && explicit) return `codex:${prefix}:${explicit}`;
      return `codex:${prefix}:${hashId(record.timestamp || '', JSON.stringify(payload))}`;
    };

    if (type === 'message') {
      const role = payload.role;
      let text = contentText(payload.content);
      if (role === 'user') {
        // Codex also files its instructions and folder details as user messages.
        const kinds = payload.internal_chat_message_metadata_passthrough?.content_item_kinds;
        const setup = Array.isArray(kinds) && kinds.length > 0
          ? !kinds.some((kind) => String(kind).startsWith('user.'))
          : /^(# AGENTS\.md instructions|<environment_context>|<user_instructions>)/.test(text);
        if (setup) return;
        const images = imageCount(payload.content);
        if (!text && images === 0) return;
        const tag = parseHcMessage(text);
        if (text && lastRole === 'user' && lastText === text) return;
        const written = text;
        if (!tag) text = takeAnswers(text);
        const item = baseItem(fallbackId('msg', payload.id), at, tag ? 'agent' : 'user', tag ? tag.text : text);
        if (images > 0) item.images = images;
        if (tag) item.from = tag.from;
        addItem(item);
        lastRole = 'user';
        lastText = written;
        return;
      }
      if (role === 'assistant') {
        addMessage('assistant', text, at, fallbackId('msg', payload.id));
      }
      return;
    }

    if (type === 'reasoning') {
      const summary = Array.isArray(payload.summary)
        ? payload.summary.map((part) => (typeof part === 'string' ? part : part?.text || '')).filter(Boolean).join('\n')
        : '';
      const text = summary || (typeof payload.text === 'string' ? payload.text : '');
      if (!text) return;
      resetDedupe();
      addItem(baseItem(fallbackId('reason', payload.id), at, 'thinking', text));
      return;
    }

    if (type === 'function_call' || type === 'custom_tool_call') {
      const isCustom = type === 'custom_tool_call';
      const rawInput = isCustom ? payload.input : payload.arguments;
      const callId = payload.call_id || payload.id;
      const id = callId ? `codex:call:${callId}` : fallbackId('call', null);
      if (String(payload.name).startsWith('request_user_input') && addQuestion(payload, parseArgs(rawInput), at, id)) return;
      const status = payload.status === 'failed' || payload.status === 'error' ? 'error' : 'running';
      addToolCall(payload.name, rawInput, at, payload.call_id, id, isCustom, status);
      return;
    }

    if (type === 'function_call_output' || type === 'custom_tool_call_output') {
      const output = contentText(payload.output) || (typeof payload.output === 'string' ? payload.output : '');
      addToolOutput(payload.call_id, output, at);
      return;
    }

    if (type === 'compaction') {
      const id = `codex:compaction:${payload.id || fallbackId('compaction', null)}`;
      if (!items.has(id)) addNotice('Conversation compacted', at, id);
      return;
    }

    if (typeof type === 'string' && type.includes('error')) {
      const text = payload.message || payload.error?.message || 'Codex error';
      addNotice(String(text), at, fallbackId('error', payload.id));
    }
  }

  function eventItem(record, offset, at) {
    const payload = record.payload;
    if (!payload || typeof payload !== 'object') return;
    const type = payload.type;
    const fallbackId = (prefix, explicit) => {
      if (typeof explicit === 'string' && explicit) return `codex:${prefix}:${explicit}`;
      return `codex:${prefix}:${hashId(record.timestamp || '', JSON.stringify(payload))}`;
    };

    if (type === 'item_completed') {
      const item = payload.item;
      if (!item || typeof item !== 'object') return;
      addInner(item, at);
      return;
    }

    if (type === 'user_message') {
      const text = typeof payload.message === 'string' ? payload.message : typeof payload.text === 'string' ? payload.text : '';
      const images = Array.isArray(payload.images) ? payload.images.length : 0;
      if (!text && images === 0) return;
      const tag = parseHcMessage(text);
      if (text && lastRole === 'user' && lastText === text) return;
      const item = baseItem(fallbackId('msg', null), at, tag ? 'agent' : 'user', tag ? tag.text : text);
      if (tag) item.from = tag.from;
      if (images > 0) item.images = images;
      addItem(item);
      lastRole = 'user';
      lastText = text;
      return;
    }

    if (type === 'agent_message') {
      const text = typeof payload.message === 'string' ? payload.message : typeof payload.text === 'string' ? payload.text : '';
      if (!text) return;
      addMessage('assistant', text, at, fallbackId('msg', null));
      return;
    }

    if (type === 'agent_reasoning') {
      const text = typeof payload.text === 'string' ? payload.text : typeof payload.message === 'string' ? payload.message : '';
      if (!text) return;
      resetDedupe();
      addItem(baseItem(fallbackId('reason', null), at, 'thinking', text));
      return;
    }

    if (type === 'turn_aborted') {
      const reason = typeof payload.reason === 'string' && payload.reason && payload.reason !== 'interrupted'
        ? `Interrupted: ${payload.reason}`
        : 'Interrupted';
      addNotice(reason, at, fallbackId('aborted', null));
      return;
    }

    if (typeof type === 'string' && type.includes('error')) {
      const text = payload.message || payload.error?.message || 'Codex error';
      addNotice(String(text), at, fallbackId('error', null));
    }
  }

  function applyRecord(record, offset, emitNow = true) {
    if (!record || typeof record !== 'object') return;
    suppress = emitNow === false;
    try {
      const at = parseTime(record.timestamp ?? record.payload?.timestamp, 0);
      if (record.type === 'session_meta') return;
      if (record.type === 'response_item') {
        responseItem(record, offset, at);
        return;
      }
      if (record.type === 'event_msg') {
        eventItem(record, offset, at);
        return;
      }
      if (record.type === 'compacted') {
        const payload = record.payload || {};
        const id = `codex:compacted:${payload.window_id || payload.previous_window_id || record.ordinal || hashId(record.timestamp || '', String(offset ?? ''))}`;
        if (!items.has(id)) addNotice('Conversation compacted', at, id);
        return;
      }
      if (record.type && String(record.type).includes('error')) {
        const payload = record.payload || {};
        const text = payload.message || payload.error?.message || 'Codex error';
        addNotice(String(text), at, `codex:error:${record.ordinal ?? offset ?? hashId(record.timestamp || '', text)}`);
      }
    } finally {
      suppress = false;
    }
  }

  function reset() {
    items.clear();
    order.length = 0;
    calls.clear();
    cells.length = 0;
    aliases.clear();
    questions.clear();
    resetDedupe();
  }

  return {
    applyRecord,
    reset,
    items,
    order,
    aliases,
    listItem,
    fullItem,
  };
}

export async function openCodex(source, { onItems } = {}) {
  const file = typeof source === 'string' ? source : source?.path;
  if (typeof file !== 'string' || file.length === 0) throw new Error('Codex source needs a path');
  const handle = await fsp.open(file, 'r');
  let stat;
  let tail;
  try {
    stat = await handle.stat();
    tail = await readInitialTail(handle, stat.size);
  } finally {
    await handle.close().catch(() => {});
  }

  let scanStart = tail.start;
  let records = tail.records.slice();
  const state = createState(onItems);
  for (const entry of records) state.applyRecord(entry.record, entry.offset, false);

  const following = followJsonl(file, {
    from: tail.completeEnd,
    onRecords(batch) {
      for (const record of batch) {
        records.push({ record, offset: null });
        state.applyRecord(record, null, true);
      }
    },
    onReset() {
      // The file was replaced or truncated: read it again from the start.
      records = [];
      scanStart = 0;
      state.reset();
    },
  });

  async function expandEarlier() {
    if (scanStart <= 0) return false;
    const handle = await fsp.open(file, 'r');
    let newStart;
    let result;
    try {
      const stat = await handle.stat();
      if (stat.size === 0) return false;
      newStart = await findEarlierStart(handle, Math.min(scanStart, stat.size));
      if (newStart >= scanStart) return false;
      result = await readLines(handle, newStart, scanStart);
    } finally {
      await handle.close().catch(() => {});
    }
    scanStart = newStart;
    records = result.records.concat(records);
    state.reset();
    for (const entry of records) state.applyRecord(entry.record, entry.offset, false);
    return true;
  }

  async function latest(limit = 60) {
    const size = Math.max(1, Number(limit) || 60);
    while (state.order.length < size && scanStart > 0) {
      if (!(await expandEarlier())) break;
    }
    const ids = state.order.slice(Math.max(0, state.order.length - size));
    return {
      items: ids.map((id) => listItem(state.items.get(id))),
      more: state.order.length > ids.length || scanStart > 0,
    };
  }

  async function older(id, limit = 60) {
    const size = Math.max(1, Number(limit) || 60);
    const place = () => state.order.indexOf(state.aliases.get(id) ?? id);
    let index = place();
    while (index === -1 && scanStart > 0) {
      if (!(await expandEarlier())) break;
      index = place();
    }
    if (index === -1) return { items: [], more: false };
    while (index < size && scanStart > 0) {
      if (!(await expandEarlier())) break;
      index = place();
      if (index === -1) return { items: [], more: false };
    }
    const start = Math.max(0, index - size);
    const ids = state.order.slice(start, index);
    return {
      items: ids.map((itemId) => listItem(state.items.get(itemId))),
      more: start > 0 || scanStart > 0,
    };
  }

  async function item(id) {
    const get = () => state.items.get(state.aliases.get(id) ?? id);
    let found = get();
    while (!found && scanStart > 0) {
      if (!(await expandEarlier())) break;
      found = get();
    }
    return found ? fullItem(found) : null;
  }

  return {
    latest,
    older,
    item,
    close() {
      following?.close();
    },
  };
}

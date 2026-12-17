// Claude Code transcript reader.
//
// matchClaude({terminal, pid, cwd, startedAt?, sessionsDir?, projectsDir?}) -> source | null
//   First reads ~/.claude/sessions/<pid>.json, checks procStart against
//   `ps -o lstart=` in UTC so a reused pid does not match, and finds the
//   transcript in ~/.claude/projects/*/<sessionId>.jsonl.
//   When that file is missing or does not match (for example when Claude runs
//   in a sandbox with another pid domain), scans ~/.claude/sessions/*.json for
//   an interactive session in the same folder whose transcript exists, skips
//   host-pid files that belong to another live process, and picks the session
//   starting closest after the terminal's startedAt (newest updatedAt when
//   startedAt is missing). Scan matches have matchedBy: 'scan'.
//
// openClaude(source, {onItems}) -> {latest(limit), older(id, limit), item(id), close()}
//   Reads the end of the file first, follows it live, and watches the session
//   file so a /clear or /resume (new sessionId) switches files with a notice.
//
// Item.question.answers is an object keyed by question id; single answers are
// strings and multi-select answers are string arrays.

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs/promises';
import { watchFile, unwatchFile } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { followJsonl } from './follow.mjs';
import { readAnswer } from './question.mjs';

const execFileAsync = promisify(execFile);
const TEXT_LIMIT = 4000;
const THINKING_LIMIT = 240;
const DETAIL_LIMIT = 64 * 1024;
const CHUNK = 256 * 1024;

function normalizeSpace(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

async function processStartOf(pid) {
  try {
    const { stdout } = await execFileAsync('ps', ['-p', String(pid), '-o', 'lstart='], {
      env: { ...process.env, TZ: 'UTC' },
    });
    const text = normalizeSpace(stdout);
    return text || null;
  } catch {
    return null;
  }
}

async function samePath(a, b) {
  const ra = path.resolve(a);
  const rb = path.resolve(b);
  if (ra === rb) return true;
  try {
    return (await fs.realpath(ra)) === (await fs.realpath(rb));
  } catch {
    return false;
  }
}

function encodeProjectDir(cwd) {
  return String(cwd).replace(/[^A-Za-z0-9-]/g, '-');
}

async function findTranscript(projectsDir, sessionId) {
  let entries;
  try {
    entries = await fs.readdir(projectsDir, { withFileTypes: true });
  } catch {
    return null;
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const candidate = path.join(projectsDir, entry.name, `${sessionId}.jsonl`);
    try {
      const stat = await fs.stat(candidate);
      if (stat.isFile()) return candidate;
    } catch {}
  }
  return null;
}

function isLivePid(pid) {
  const value = Number(pid);
  if (!Number.isInteger(value) || value <= 0) return false;
  try {
    process.kill(value, 0);
    return true;
  } catch {
    return false;
  }
}

function sourceFrom(session, { transcript, sessionsFile, sessionsDir, projectsDir, pid, cwd, matchedBy }) {
  const source = {
    program: 'claude',
    sessionId: session.sessionId,
    cwd: session.cwd ?? cwd ?? '',
    path: transcript,
    pid,
    sessionsFile,
    sessionsDir,
    projectsDir,
  };
  if (matchedBy) source.matchedBy = matchedBy;
  return source;
}

async function matchClaudeByScan({ rawPid, cwd, startedAt, sessionsDir, projectsDir, exactFile }) {
  if (!cwd) return null;
  let names;
  try {
    names = await fs.readdir(sessionsDir);
  } catch {
    return null;
  }
  const candidates = [];
  for (const name of names) {
    if (!name.endsWith('.json')) continue;
    const file = path.join(sessionsDir, name);
    if (exactFile && file === exactFile) continue;
    let session;
    try {
      session = JSON.parse(await fs.readFile(file, 'utf8'));
    } catch {
      continue;
    }
    if (!session || typeof session.sessionId !== 'string' || !session.sessionId) continue;
    if (session.kind !== undefined && session.kind !== null && session.kind !== 'interactive') continue;
    if (typeof session.cwd !== 'string' || !session.cwd) continue;
    if (!(await samePath(cwd, session.cwd))) continue;
    const pidDomain = session.pidDomain ?? process.platform;
    if (
      pidDomain === process.platform &&
      String(session.pid) !== String(rawPid) &&
      isLivePid(session.pid)
    ) {
      continue;
    }
    const transcript = await findTranscript(projectsDir, session.sessionId);
    if (!transcript) continue;
    candidates.push({ session, file, transcript });
  }
  if (candidates.length === 0) return null;

  const hasStartedAt = Number.isFinite(startedAt);
  let pool = candidates;
  let metric;
  let pickNewest = false;
  if (hasStartedAt) {
    const timed = candidates.filter((candidate) => Number.isFinite(candidate.session.startedAt));
    if (timed.length > 0) {
      const preferred = timed.filter((candidate) => candidate.session.startedAt >= startedAt - 5000);
      const base = preferred.length > 0 ? preferred : timed;
      const after = base.filter((candidate) => candidate.session.startedAt >= startedAt);
      pool = after.length > 0 ? after : base;
      metric = (candidate) => candidate.session.startedAt;
    }
  }
  if (!metric) {
    metric = (candidate) =>
      Number.isFinite(candidate.session.updatedAt) ? candidate.session.updatedAt : 0;
    pickNewest = true;
    pool = candidates;
  }

  let best = null;
  for (const candidate of pool) {
    if (
      !best ||
      (pickNewest ? metric(candidate) > metric(best) : metric(candidate) < metric(best))
    ) {
      best = candidate;
    }
  }
  if (!best) return null;
  const close = pool.some(
    (candidate) => candidate !== best && Math.abs(metric(candidate) - metric(best)) <= 2000,
  );
  if (close) return null;
  return sourceFrom(best.session, {
    transcript: best.transcript,
    sessionsFile: best.file,
    sessionsDir,
    projectsDir,
    pid: best.session.pid,
    cwd,
    matchedBy: 'scan',
  });
}

export async function matchClaude({
  terminal,
  pid,
  cwd,
  startedAt,
  sessionsDir = path.join(os.homedir(), '.claude', 'sessions'),
  projectsDir = path.join(os.homedir(), '.claude', 'projects'),
} = {}) {
  const rawPid = pid ?? terminal?.pid;
  const hasPid = rawPid !== undefined && rawPid !== null && /^\d+$/.test(String(rawPid));
  let exactFile = null;
  if (hasPid) {
    exactFile = path.join(sessionsDir, `${rawPid}.json`);
    let session;
    try {
      session = JSON.parse(await fs.readFile(exactFile, 'utf8'));
    } catch {
      session = null;
    }
    if (session && typeof session.sessionId === 'string' && session.sessionId) {
      if (typeof session.procStart === 'string' && session.procStart) {
        const actualStart = await processStartOf(rawPid);
        if (
          actualStart &&
          normalizeSpace(session.procStart) === actualStart &&
          (!cwd || !session.cwd || (await samePath(cwd, session.cwd)))
        ) {
          const transcript = await findTranscript(projectsDir, session.sessionId);
          if (transcript) {
            return sourceFrom(session, {
              transcript,
              sessionsFile: exactFile,
              sessionsDir,
              projectsDir,
              pid: Number(rawPid),
              cwd,
            });
          }
        }
      }
    }
  }
  return matchClaudeByScan({ rawPid, cwd, startedAt, sessionsDir, projectsDir, exactFile });
}

// ---- text helpers -------------------------------------------------------

function trimBlankLines(text) {
  return String(text ?? '').replace(/^\s*\n/, '').trimEnd();
}

function oneLine(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

function truncate(value, max = 80) {
  const text = oneLine(value);
  return text.length > max ? `${text.slice(0, max - 3)}...` : text;
}

function capitalize(value) {
  return value ? value[0].toUpperCase() + value.slice(1) : value;
}

function baseName(file) {
  const text = String(file ?? '').replace(/\\/g, '/').replace(/\/+$/, '');
  return text.split('/').pop() || text || 'file';
}

function capBytes(value, limit = DETAIL_LIMIT) {
  if (typeof value !== 'string') return undefined;
  if (Buffer.byteLength(value) <= limit) return value;
  return Buffer.from(value).subarray(0, limit).toString('utf8').replace(/\uFFFD+$/, '');
}

function humanizeName(name) {
  const raw = String(name ?? '');
  if (!raw) return 'Tool';
  const mcp = /^mcp__(.+?)__(.+)$/.exec(raw);
  if (mcp) {
    const serverWords = mcp[1]
      .replace(/^plugin_/, '')
      .replace(/[_-]+/g, ' ')
      .split(' ')
      .filter(Boolean)
      .filter((word, index, list) => index === 0 || word !== list[index - 1]);
    const toolWords = mcp[2].replace(/[_-]+/g, ' ').trim();
    return truncate(`${capitalize(serverWords.join(' '))}: ${toolWords || 'tool'}`, 80);
  }
  const spaced = raw
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .trim();
  return truncate(capitalize(spaced || raw), 80);
}

function firstCommandLine(command) {
  return String(command ?? '')
    .split('\n')
    .map((line) => line.trim())
    .find(Boolean) ?? '';
}

function toolTitle(name, input = {}) {
  const file = input.file_path ?? input.path ?? input.filePath;
  switch (name) {
    case 'Read':
      return `Read ${baseName(file)}`;
    case 'Edit':
    case 'MultiEdit':
      return `Edited ${baseName(file)}`;
    case 'Write':
      return `Wrote ${baseName(file)}`;
    case 'Bash':
    case 'bash':
    case 'Monitor': {
      // The agent's own words read better on a phone; the command is in the detail.
      if (input.description) return truncate(oneLine(input.description), 120);
      const command = firstCommandLine(input.command);
      if (command) return truncate(`Ran ${command}`, 80);
      return 'Ran command';
    }
    case 'Grep': {
      const pattern = oneLine(input.pattern);
      return truncate(pattern ? `Searched for ${pattern}` : 'Searched files', 80);
    }
    case 'Glob': {
      const pattern = oneLine(input.pattern);
      return truncate(pattern ? `Searched files ${pattern}` : 'Searched files', 80);
    }
    case 'Task':
    case 'Agent': {
      const description = oneLine(input.description);
      return truncate(description ? `Started agent: ${description}` : 'Started agent', 80);
    }
    case 'WebFetch': {
      const url = oneLine(input.url);
      let target = url;
      try {
        const parsed = new URL(url);
        target = parsed.hostname + (parsed.pathname && parsed.pathname !== '/' ? parsed.pathname : '');
      } catch {}
      return truncate(`Fetched ${target || 'page'}`, 80);
    }
    case 'WebSearch': {
      const query = oneLine(input.query);
      return truncate(query ? `Searched the web for ${query}` : 'Searched the web', 80);
    }
    case 'TodoWrite': {
      const todos = Array.isArray(input.todos) ? input.todos : null;
      if (todos) {
        const done = todos.filter((todo) => todo?.status === 'completed').length;
        return `Updated todo list (${done}/${todos.length})`;
      }
      return 'Updated todo list';
    }
    case 'AskUserQuestion':
      return 'Asked a question';
    case 'ToolSearch': {
      const query = oneLine(input.query);
      return truncate(query ? `Searched tools for ${query}` : 'Searched tools', 80);
    }
    case 'Skill': {
      const skill = oneLine(input.skill);
      return truncate(skill ? `Used skill ${skill}` : 'Used skill', 80);
    }
    case 'SendMessage': {
      const to = oneLine(input.to ?? input.recipient);
      return truncate(to ? `Sent message to ${to}` : 'Sent message', 80);
    }
    case 'TaskStop': {
      const id = oneLine(input.task_id);
      return truncate(id ? `Stopped task ${id}` : 'Stopped task', 80);
    }
    default:
      return humanizeName(name);
  }
}

function splitLines(value) {
  if (!value) return [];
  const lines = String(value).split('\n');
  if (lines[lines.length - 1] === '') lines.pop();
  return lines;
}

function unifiedDiff(oldText, newText, filePath = '') {
  const a = splitLines(oldText ?? '');
  const b = splitLines(newText ?? '');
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
  const context = 3;
  const oldStart = Math.max(0, prefix - context);
  const oldEnd = Math.min(a.length, a.length - suffix + context);
  const newStart = Math.max(0, prefix - context);
  const newEnd = Math.min(b.length, b.length - suffix + context);
  const oldCount = oldEnd - oldStart;
  const newCount = newEnd - newStart;
  const oldHeader = oldCount === 0 ? oldStart : oldStart + 1;
  const newHeader = newCount === 0 ? newStart : newStart + 1;
  const target = String(filePath || 'file').replace(/^[\\/]+/, '') || 'file';
  const lines = [`--- a/${target}`, `+++ b/${target}`, `@@ -${oldHeader},${oldCount} +${newHeader},${newCount} @@`];
  for (let i = oldStart; i < prefix; i++) lines.push(` ${a[i]}`);
  for (let i = prefix; i < a.length - suffix; i++) lines.push(`-${a[i]}`);
  for (let j = prefix; j < b.length - suffix; j++) lines.push(`+${b[j]}`);
  for (let i = a.length - suffix; i < oldEnd; i++) lines.push(` ${a[i]}`);
  return capBytes(`${lines.join('\n')}\n`, DETAIL_LIMIT);
}

function inputDetail(input) {
  if (input === undefined) return undefined;
  try {
    return capBytes(JSON.stringify(input, null, 2), DETAIL_LIMIT);
  } catch {
    return undefined;
  }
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
  return {
    added: b.length - prefix - suffix,
    removed: a.length - prefix - suffix,
  };
}

function editStats(name, input) {
  if (name === 'Edit') {
    if (typeof input.old_string !== 'string' || typeof input.new_string !== 'string') return null;
    return editLineStats(input.old_string, input.new_string);
  }
  if (name === 'MultiEdit') {
    if (!Array.isArray(input.edits) || input.edits.length === 0) return null;
    let added = 0;
    let removed = 0;
    for (const edit of input.edits) {
      if (!edit || typeof edit.old_string !== 'string' || typeof edit.new_string !== 'string') {
        return null;
      }
      const stats = editLineStats(edit.old_string, edit.new_string);
      added += stats.added;
      removed += stats.removed;
    }
    return { added, removed };
  }
  return null;
}

function isNewFileWrite(data) {
  const meta = data.toolUseResult;
  if (meta && typeof meta === 'object') {
    if (meta.type === 'create') return true;
    if (meta.type === 'update') return false;
    if (meta.originalFile === null) return true;
  }
  const output = typeof data.output === 'string' ? data.output.trim() : '';
  return /^File created successfully\b/i.test(output);
}

function extractText(content) {
  if (typeof content === 'string') return trimBlankLines(content);
  if (!Array.isArray(content)) return '';
  return content
    .filter((block) => block && (block.type === 'text' || block.type === 'input_text' || block.type === 'output_text'))
    .map((block) => trimBlankLines(block.text ?? ''))
    .filter(Boolean)
    .join('\n');
}

function extractTextBlocks(texts) {
  return texts.map((text) => trimBlankLines(text ?? '')).filter(Boolean).join('\n');
}

function resultContent(content) {
  if (typeof content === 'string') return { text: content, images: 0 };
  if (!Array.isArray(content)) return { text: '', images: 0 };
  const parts = [];
  let images = 0;
  for (const block of content) {
    if (!block || typeof block !== 'object') continue;
    if (block.type === 'text' && typeof block.text === 'string') parts.push(block.text);
    else if (block.type === 'image') images++;
  }
  return { text: parts.join('\n'), images };
}

// ---- Claude Code UI cleanup (after T3 Code's AgentSessionScanner) -------

// Copied from pingdotgg/t3code (MIT, T3 Tools Inc.) and simplified.
function leadingBlocksEnd(text, makeRegex) {
  const re = makeRegex();
  let end = 0;
  for (;;) {
    re.lastIndex = end;
    if (!re.test(text)) break;
    end = re.lastIndex;
  }
  return end;
}

function claudeUiOutputEnd(text) {
  return leadingBlocksEnd(
    text,
    () => /<(local-command-stdout|local-command-stderr|local-command-caveat|bash-stdout|bash-stderr)>[\s\S]*?<\/\1>\s*/y,
  );
}

function isClaudeShellOutput(text) {
  if (text.startsWith('<bash-stderr>')) return text.endsWith('</bash-stderr>');
  if (!text.startsWith('<bash-stdout>')) return false;
  return (
    text.endsWith('</bash-stdout>') ||
    (text.endsWith('</bash-stderr>') && /<\/bash-stdout>\s*<bash-stderr>/.test(text))
  );
}

function claudeCommand(text) {
  if (!/^<command-(?:name|message)>/.test(text)) return null;
  if (
    leadingBlocksEnd(
      text,
      () => /<command-(name|message|args)>[\s\S]*?<\/command-\1>\s*/y,
    ) !== text.length
  ) {
    return null;
  }
  const name =
    /<command-name>([^<]*)<\/command-name>/.exec(text)?.[1]?.trim() ||
    `/${/<command-message>([^<]*)<\/command-message>/.exec(text)?.[1]?.trim() ?? ''}`;
  const args = /<command-args>([\s\S]*?)<\/command-args>/.exec(text)?.[1]?.trim() ?? '';
  return args.length === 0 ? name : `${name} ${args}`;
}

const INTERRUPTED_RE = /^\[Request interrupted by user(?: for tool use)?\]$/;

function cleanUserText(text) {
  const scratch =
    /^<system-reminder>\s*The user started this session without choosing a project folder, so your working directory is a scratch workspace the app created for it:[\s\S]*?<\/system-reminder>(?:\r?\n)?/.exec(
      text,
    );
  let value = scratch ? text.slice(scratch[0].length) : text;
  const outputEnd = claudeUiOutputEnd(value);
  if (
    outputEnd === value.length ||
    value.startsWith('<task-notification>') ||
    isClaudeShellOutput(value) ||
    INTERRUPTED_RE.test(value.trim())
  ) {
    return '';
  }
  const shellInput = /^<bash-input>([\s\S]*)<\/bash-input>$/.exec(value)?.[1];
  if (shellInput !== undefined) return `!${shellInput}`;
  return claudeCommand(value) ?? value;
}

function parseHcMessage(text) {
  const match = /^<hc\b[^>]*\bfrom=(["'])(.*?)\1[^>]*>/.exec(text);
  if (!match) return null;
  let body = text.slice(match[0].length);
  const closing = /<\/hc>\s*$/.exec(body);
  if (closing) body = body.slice(0, closing.index);
  return { from: match[2], text: body.trim() };
}

function interruptionText(text) {
  if (!INTERRUPTED_RE.test(text.trim())) return null;
  return /for tool use/.test(text) ? 'Interrupted tool use' : 'Interrupted by user';
}

// ---- records -> items ---------------------------------------------------

function timestampMs(value) {
  if (typeof value !== 'string') return 0;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function buildQuestion(input) {
  const rawQuestions = Array.isArray(input?.questions) ? input.questions : [];
  const questions = rawQuestions.map((question, index) => ({
    id: `q${index}`,
    header: typeof question?.header === 'string' ? question.header : '',
    text: typeof question?.question === 'string' ? question.question : '',
    multi: Boolean(question?.multiSelect),
    options: Array.isArray(question?.options)
      ? question.options.map((option) => ({
          label: typeof option?.label === 'string' ? option.label : String(option?.label ?? ''),
          description: typeof option?.description === 'string' ? option.description : '',
        }))
      : [],
  }));
  return { questions, answers: {} };
}

function answersFrom(toolUseResult, questions) {
  const answers = {};
  const raw =
    toolUseResult && typeof toolUseResult === 'object' && toolUseResult.answers &&
    typeof toolUseResult.answers === 'object'
      ? toolUseResult.answers
      : null;
  if (!raw) return answers;
  for (const question of questions) {
    let value;
    if (question.text in raw) value = raw[question.text];
    else if (question.header && question.header in raw) value = raw[question.header];
    else {
      const key = Object.keys(raw).find(
        (candidate) =>
          candidate.trim() === question.text.trim() ||
          (question.header && candidate.trim() === question.header.trim()),
      );
      if (key !== undefined) value = raw[key];
    }
    if (value === undefined) continue;
    answers[question.id] = readAnswer(value, question);
  }
  return answers;
}

function listItem(item) {
  const out = { id: item.id, at: item.at, kind: item.kind };
  if (item.text !== undefined) {
    const limit = item.kind === 'thinking' ? THINKING_LIMIT : TEXT_LIMIT;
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
  if (item.question) {
    out.question = {
      questions: item.question.questions,
      answers: { ...item.question.answers },
    };
  }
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
      out.tool.detail = { ...item.tool.detail };
    }
  }
  if (item.question) {
    out.question = {
      questions: item.question.questions,
      answers: { ...item.question.answers },
    };
  }
  return out;
}

function parseLineRecords(buffer, baseOffset) {
  const records = [];
  let start = 0;
  while (start < buffer.length) {
    const newline = buffer.indexOf(0x0a, start);
    if (newline === -1) break;
    const line = buffer.subarray(start, newline).toString('utf8').trim();
    if (line) {
      try {
        records.push({ record: JSON.parse(line), offset: baseOffset + start });
      } catch {}
    }
    start = newline + 1;
  }
  return records;
}

async function findLastNewline(handle, size) {
  const block = 64 * 1024;
  let end = size;
  while (end > 0) {
    const start = Math.max(0, end - block);
    const buffer = Buffer.alloc(end - start);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, start);
    const index = buffer.subarray(0, bytesRead).lastIndexOf(0x0a);
    if (index !== -1) return start + index;
    end = start;
  }
  return -1;
}

async function readRange(handle, start, end) {
  const length = end - start;
  if (length <= 0) return Buffer.alloc(0);
  const buffer = Buffer.alloc(length);
  let offset = 0;
  while (offset < length) {
    const { bytesRead } = await handle.read(buffer, offset, length - offset, start + offset);
    if (bytesRead === 0) break;
    offset += bytesRead;
  }
  return buffer.subarray(0, offset);
}

async function initTailFile(fileState) {
  fileState.initialized = true;
  fileState.windowStart = 0;
  fileState.carry = Buffer.alloc(0);
  fileState.endOffset = 0;
  let handle;
  try {
    handle = await fs.open(fileState.path, 'r');
  } catch (error) {
    if (error?.code === 'ENOENT' || error?.code === 'EACCES') return [];
    throw error;
  }
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size === 0) return [];
    const lastNewline = await findLastNewline(handle, stat.size);
    if (lastNewline === -1) return [];
    const endOffset = lastNewline + 1;
    fileState.endOffset = endOffset;
    const start = Math.max(0, endOffset - CHUNK);
    const buffer = await readRange(handle, start, endOffset);
    if (start === 0) {
      fileState.windowStart = 0;
      fileState.carry = Buffer.alloc(0);
      return parseLineRecords(buffer, 0);
    }
    const firstNewline = buffer.indexOf(0x0a);
    if (firstNewline === -1) {
      fileState.windowStart = start;
      fileState.carry = Buffer.from(buffer);
      return [];
    }
    fileState.windowStart = start;
    fileState.carry = Buffer.from(buffer.subarray(0, firstNewline + 1));
    const rest = buffer.subarray(firstNewline + 1);
    return rest.length > 0 ? parseLineRecords(rest, start + firstNewline + 1) : [];
  } finally {
    await handle.close().catch(() => {});
  }
}

async function readEarlierFile(fileState) {
  if (fileState.windowStart === 0) return [];
  let handle;
  try {
    handle = await fs.open(fileState.path, 'r');
  } catch (error) {
    if (error?.code === 'ENOENT' || error?.code === 'EACCES') return [];
    throw error;
  }
  try {
    const stat = await handle.stat();
    if (!stat.isFile()) return [];
    const end = Math.min(fileState.windowStart, stat.size);
    const start = Math.max(0, end - CHUNK);
    const chunk = await readRange(handle, start, end);
    const combined = Buffer.concat([chunk, fileState.carry]);
    if (start === 0) {
      fileState.windowStart = 0;
      fileState.carry = Buffer.alloc(0);
      return parseLineRecords(combined, 0);
    }
    const firstNewline = combined.indexOf(0x0a);
    if (firstNewline === -1) {
      fileState.windowStart = start;
      fileState.carry = combined;
      return [];
    }
    fileState.windowStart = start;
    fileState.carry = Buffer.from(combined.subarray(0, firstNewline + 1));
    const rest = combined.subarray(firstNewline + 1);
    return rest.length > 0 ? parseLineRecords(rest, start + firstNewline + 1) : [];
  } finally {
    await handle.close().catch(() => {});
  }
}

async function readSessionId(file) {
  try {
    const parsed = JSON.parse(await fs.readFile(file, 'utf8'));
    return typeof parsed?.sessionId === 'string' && parsed.sessionId ? parsed.sessionId : null;
  } catch {
    return null;
  }
}

export async function openClaude(source, { onItems, interval = 100 } = {}) {
  const projectsDir = source.projectsDir ?? path.join(os.homedir(), '.claude', 'projects');
  const sessionsFile = source.sessionsFile ?? null;
  let sessionId = source.sessionId;
  let closed = false;
  let liveSeq = 0;
  let sessionSwitchSeq = 0;
  let lastLimit = 60;

  const items = [];
  const byId = new Map();
  const toolItems = new Map();
  const pendingResults = new Map();
  let queue = Promise.resolve();

  function createSession(filePath, sessionStartIndex) {
    return {
      filePath,
      sessionStartIndex,
      fileState: { path: filePath, initialized: false, windowStart: 0, carry: Buffer.alloc(0), endOffset: 0 },
      follow: null,
      followStarted: false,
    };
  }

  let current = createSession(source.path, 0);

  function enqueue(task) {
    const run = queue.then(task, task);
    queue = run.catch(() => {});
    return run;
  }

  function emit(list) {
    if (!closed && onItems && list.length > 0) onItems(list);
  }

  function applyResult(target, data) {
    if (target.kind === 'tool') {
      target.tool.status = data.isError ? 'error' : 'ok';
      const output = capBytes(data.output ?? '', DETAIL_LIMIT);
      if (output) {
        target.tool.detail = target.tool.detail ?? {};
        target.tool.detail.output = output;
      }
      if (data.images > 0) target.images = data.images;
      if (
        target.tool.name === 'Write' &&
        typeof target.writeLines === 'number' &&
        isNewFileWrite(data)
      ) {
        target.tool.added = target.writeLines;
        target.tool.removed = 0;
      }
    } else if (target.kind === 'question') {
      target.question.answers = answersFrom(data.toolUseResult, target.question.questions);
    }
  }

  function applyRecord(record, offset, activeSessionId, ctx) {
    if (!record || typeof record !== 'object') return;
    const type = record.type;
    if (type !== 'user' && type !== 'assistant' && type !== 'system' && type !== 'attachment') return;
    if (record.isSidechain === true) return;

    const base =
      typeof record.uuid === 'string' && record.uuid
        ? record.uuid
        : typeof offset === 'number'
          ? `${activeSessionId ?? 's'}:line-${offset}`
          : `${activeSessionId ?? 's'}:live-${liveSeq++}`;
    const at = timestampMs(record.timestamp);

    function add(item) {
      if (!item || !item.id || byId.has(item.id)) return null;
      byId.set(item.id, item);
      ctx.added.push(item);
      ctx.addedIds.add(item.id);
      return item;
    }

    function markUpdated(item) {
      if (!item || ctx.addedIds.has(item.id) || ctx.updatedIds.has(item.id)) return;
      ctx.updatedIds.add(item.id);
      ctx.updated.push(item);
    }

    function addNotice(id, text, kind = 'notice') {
      if (!text) return;
      return add({ id, at, kind, text });
    }

    function addUserOrAgent(rawText, images, id) {
      const text = trimBlankLines(rawText);
      if (!text) {
        if (images > 0) add({ id, at, kind: 'user', text: '', images });
        return;
      }
      const hc = parseHcMessage(text);
      if (hc) {
        const agentItem = { id, at, kind: 'agent', text: hc.text, from: hc.from };
        if (images > 0) agentItem.images = images;
        add(agentItem);
        return;
      }
      const cleaned = cleanUserText(text);
      if (!cleaned) {
        if (images > 0) add({ id, at, kind: 'user', text: '', images });
        return;
      }
      const userItem = { id, at, kind: 'user', text: cleaned };
      if (images > 0) userItem.images = images;
      add(userItem);
    }

    function addTool(block, index, baseId) {
      const input = block.input && typeof block.input === 'object' ? block.input : {};
      let item;
      if (block.name === 'AskUserQuestion') {
        item = {
          id: `${baseId}:${index}`,
          at,
          kind: 'question',
          question: buildQuestion(input),
        };
      } else {
        const detail = {};
        const inputText = inputDetail(input);
        if (inputText !== undefined) detail.input = inputText;
        if (block.name === 'Edit' && typeof input.old_string === 'string' && typeof input.new_string === 'string') {
          detail.diff = unifiedDiff(input.old_string, input.new_string, input.file_path ?? '');
        } else if (block.name === 'MultiEdit' && Array.isArray(input.edits)) {
          const diffs = input.edits
            .filter((edit) => edit && typeof edit.old_string === 'string' && typeof edit.new_string === 'string')
            .map((edit) => unifiedDiff(edit.old_string, edit.new_string, input.file_path ?? ''));
          if (diffs.length > 0) detail.diff = capBytes(diffs.join(''), DETAIL_LIMIT);
        }
        const tool = {
          name: block.name ?? 'Tool',
          title: toolTitle(block.name ?? 'Tool', input),
          status: 'running',
        };
        const stats = editStats(block.name ?? 'Tool', input);
        if (stats) {
          tool.added = stats.added;
          tool.removed = stats.removed;
        }
        if (Object.keys(detail).length > 0) tool.detail = detail;
        item = { id: `${baseId}:${index}`, at, kind: 'tool', tool };
        if (block.name === 'Write' && typeof input.content === 'string') {
          item.writeLines = lineCount(input.content);
        }
      }
      const created = add(item);
      if (!created) return;
      if (typeof block.id === 'string' && block.id) {
        toolItems.set(block.id, created);
        const pending = pendingResults.get(block.id);
        if (pending) {
          pendingResults.delete(block.id);
          applyResult(created, pending);
        }
      }
    }

    function applyToolResult(block, toolUseResult) {
      if (!block || typeof block.tool_use_id !== 'string' || !block.tool_use_id) return;
      const { text, images } = resultContent(block.content);
      const data = {
        output: text,
        images,
        isError: Boolean(block.is_error),
        toolUseResult,
      };
      const target = toolItems.get(block.tool_use_id);
      if (!target) {
        pendingResults.set(block.tool_use_id, data);
        return;
      }
      applyResult(target, data);
      markUpdated(target);
    }

    if (type === 'assistant') {
      if (record.isSidechain) return;
      const message = record.message ?? {};
      const isError =
        Boolean(record.isApiErrorMessage) ||
        message.model === '<synthetic>' ||
        (typeof record.error === 'string' && record.error.length > 0);
      if (isError) {
        const text =
          extractText(message.content) ||
          (typeof record.error === 'string' ? record.error : '') ||
          (typeof record.apiError === 'string' ? record.apiError : '') ||
          'Error';
        addNotice(`${base}:notice`, trimBlankLines(text) || 'Error');
        return;
      }
      const content = message.content;
      if (typeof content === 'string') {
        const text = trimBlankLines(content);
        if (text) add({ id: `${base}:0`, at, kind: 'assistant', text });
        return;
      }
      if (!Array.isArray(content)) return;
      content.forEach((block, index) => {
        if (!block || typeof block !== 'object') return;
        if (block.type === 'text') {
          const text = trimBlankLines(block.text ?? '');
          if (text) add({ id: `${base}:${index}`, at, kind: 'assistant', text });
        } else if (block.type === 'thinking') {
          const text = trimBlankLines(block.thinking ?? block.text ?? '');
          if (text) add({ id: `${base}:${index}`, at, kind: 'thinking', text });
        } else if (block.type === 'tool_use') {
          addTool(block, index, base);
        }
      });
      return;
    }

    if (type === 'user') {
      if (record.isMeta === true || record.isCompactSummary === true) return;
      const content = record.message?.content;
      if (typeof content === 'string') {
        const raw = trimBlankLines(content);
        const interrupted = interruptionText(raw);
        if (interrupted) {
          addNotice(`${base}:interrupt`, interrupted);
          return;
        }
        if (record.interruptedByCancel) addNotice(`${base}:interrupt`, 'Interrupted by user');
        if (!raw.trim()) return;
        addUserOrAgent(raw, 0, `${base}:text`);
        return;
      }
      if (!Array.isArray(content)) return;
      let images = 0;
      let interrupted = record.interruptedByCancel ? 'Interrupted by user' : null;
      const textParts = [];
      for (const block of content) {
        if (!block || typeof block !== 'object') continue;
        if (block.type === 'text') {
          const text = block.text ?? '';
          const hit = interruptionText(text);
          if (hit) interrupted = hit;
          else textParts.push(text);
        } else if (block.type === 'image') {
          images++;
        } else if (block.type === 'tool_result') {
          applyToolResult(block, record.toolUseResult);
        }
      }
      if (interrupted) addNotice(`${base}:interrupt`, interrupted);
      const joined = extractTextBlocks(textParts);
      if (joined || images > 0) addUserOrAgent(joined, images, `${base}:text`);
      return;
    }

    if (type === 'system') {
      if (record.isSidechain) return;
      if (record.subtype === 'compact_boundary') {
        const metadata = record.compactMetadata ?? {};
        let text = 'Compacted conversation';
        if (Number.isFinite(metadata.preTokens) && Number.isFinite(metadata.postTokens)) {
          const format = (value) => Number(value).toLocaleString('en-US');
          text = `Compacted context from ${format(metadata.preTokens)} to ${format(metadata.postTokens)} tokens`;
        }
        addNotice(`${base}:notice`, text);
      } else if (record.subtype === 'api_error') {
        const error = record.error;
        let message = '';
        if (error && typeof error === 'object') {
          if (typeof error.message === 'string') message = error.message;
          else if (typeof error.formatted === 'string') message = error.formatted;
        } else if (typeof error === 'string') {
          message = error;
        }
        let text = message.trim() || 'API error';
        if (record.retryAttempt && record.maxRetries) {
          text += ` (retry ${record.retryAttempt}/${record.maxRetries})`;
        }
        addNotice(`${base}:notice`, text);
      }
      return;
    }

    if (type === 'attachment') {
      if (record.isMeta === true) return;
      const attachment = record.attachment;
      if (!attachment || attachment.type !== 'queued_command' || attachment.commandMode !== 'prompt') return;
      const prompt = attachment.prompt;
      let text = '';
      let images = 0;
      if (typeof prompt === 'string') {
        text = trimBlankLines(prompt);
      } else if (Array.isArray(prompt)) {
        const parts = [];
        for (const block of prompt) {
          if (!block || typeof block !== 'object') continue;
          if (block.type === 'text') parts.push(block.text ?? '');
          else if (block.type === 'image') images++;
        }
        text = extractTextBlocks(parts);
      }
      if (!text && images === 0) return;
      const interrupted = interruptionText(text);
      if (interrupted) {
        addNotice(`${base}:interrupt`, interrupted);
        return;
      }
      addUserOrAgent(text, images, `${base}:text`);
    }
  }

  function makeContext() {
    return { added: [], updated: [], addedIds: new Set(), updatedIds: new Set() };
  }

  async function loadChunkBackward(session) {
    const records = session.fileState.initialized
      ? await readEarlierFile(session.fileState)
      : await initTailFile(session.fileState);
    if (records.length === 0) return [];
    const ctx = makeContext();
    for (const { record, offset } of records) {
      applyRecord(record, offset, sessionId, ctx);
    }
    if (ctx.added.length > 0) {
      items.splice(session.sessionStartIndex, 0, ...ctx.added);
    }
    return ctx.added;
  }

  async function loadTill(session, limit) {
    while (
      items.length - session.sessionStartIndex < limit &&
      (!session.fileState.initialized || session.fileState.windowStart > 0)
    ) {
      const before = session.fileState.windowStart;
      const initialized = session.fileState.initialized;
      await loadChunkBackward(session);
      if (session.fileState.initialized === initialized && session.fileState.windowStart === before) break;
    }
  }

  function processLiveRecords(session, records) {
    if (closed || session !== current) return;
    const ctx = makeContext();
    for (const record of records) {
      applyRecord(record, null, sessionId, ctx);
    }
    if (ctx.added.length > 0) items.push(...ctx.added);
    const changed = [...ctx.added, ...ctx.updated];
    if (changed.length > 0) emit(changed.map(listItem));
  }

  function startFollow(session) {
    if (session.followStarted || closed) return;
    session.followStarted = true;
    session.follow = followJsonl(session.filePath, {
      from: session.fileState.endOffset,
      interval,
      onRecords: (records) => {
        enqueue(() => processLiveRecords(session, records)).catch(() => {});
      },
      onReset: () => {
        enqueue(() => handleReset(session)).catch(() => {});
      },
    });
  }

  async function handleReset(session) {
    if (closed || session !== current) return;
    session.follow?.close();
    session.follow = null;
    const notice = { id: `notice-reset-${items.length}`, at: Date.now(), kind: 'notice', text: 'Transcript changed.' };
    if (!byId.has(notice.id)) {
      byId.set(notice.id, notice);
      items.push(notice);
      emit([listItem(notice)]);
    }
    const fresh = createSession(session.filePath, items.length);
    current = fresh;
    await loadTill(fresh, lastLimit);
    const loaded = items.slice(fresh.sessionStartIndex);
    if (loaded.length > 0) emit(loaded.map(listItem));
    startFollow(fresh);
  }

  async function switchSession(newId) {
    if (closed || newId === sessionId) return;
    const old = current;
    old.follow?.close();
    old.follow = null;
    sessionId = newId;
    let transcript = await findTranscript(projectsDir, newId);
    if (!transcript && source.cwd) {
      transcript = path.join(projectsDir, encodeProjectDir(source.cwd), `${newId}.jsonl`);
    }
    if (!transcript) transcript = path.join(projectsDir, `${newId}.jsonl`);
    const notice = {
      id: `notice-session-${newId}-${++sessionSwitchSeq}`,
      at: Date.now(),
      kind: 'notice',
      text: 'Session changed.',
    };
    if (!byId.has(notice.id)) {
      byId.set(notice.id, notice);
      items.push(notice);
      emit([listItem(notice)]);
    }
    const session = createSession(transcript, items.length);
    current = session;
    await loadTill(session, lastLimit);
    const loaded = items.slice(session.sessionStartIndex);
    if (loaded.length > 0) emit(loaded.map(listItem));
    startFollow(session);
  }

  let sessionWatcher = null;
  if (sessionsFile) {
    sessionWatcher = () => {
      readSessionId(sessionsFile).then((id) => {
        if (!closed && id && id !== sessionId) {
          enqueue(() => switchSession(id)).catch(() => {});
        }
      });
    };
    watchFile(sessionsFile, { interval }, sessionWatcher);
  }

  return {
    latest(limit = 60) {
      lastLimit = limit;
      return enqueue(async () => {
        if (closed) return { items: [], more: false };
        const session = current;
        await loadTill(session, limit);
        if (!session.followStarted) startFollow(session);
        const start = Math.max(0, items.length - limit);
        return {
          items: items.slice(start).map(listItem),
          more: start > 0 || session.fileState.windowStart > 0,
        };
      });
    },
    older(id, limit = 60) {
      return enqueue(async () => {
        if (closed) return { items: [], more: false };
        const session = current;
        let index = items.findIndex((item) => item.id === id);
        if (index === -1) return { items: [], more: false };
        const canPage = index >= session.sessionStartIndex;
        while (
          canPage &&
          index < limit &&
          session.fileState.windowStart > 0 &&
          index >= session.sessionStartIndex
        ) {
          const before = session.fileState.windowStart;
          const initialized = session.fileState.initialized;
          await loadChunkBackward(session);
          const next = items.findIndex((item) => item.id === id);
          if (next === -1) return { items: [], more: false };
          index = next;
          if (session.fileState.windowStart === before && session.fileState.initialized === initialized) break;
        }
        const start = Math.max(0, index - limit);
        const canPageNow = index >= session.sessionStartIndex;
        return {
          items: items.slice(start, index).map(listItem),
          more: start > 0 || (canPageNow && session.fileState.windowStart > 0),
        };
      });
    },
    item(id) {
      return enqueue(async () => {
        const found = byId.get(id);
        return found ? fullItem(found) : null;
      });
    },
    close() {
      if (closed) return;
      closed = true;
      if (sessionWatcher && sessionsFile) unwatchFile(sessionsFile, sessionWatcher);
      current.follow?.close();
    },
  };
}

#!/usr/bin/env node
// Reports the state of each features/<slug>/ folder from its markdown, git
// history and kanban cards. Usage: node status.mjs [repo-dir] [--days N] [--json]

import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const DAY_MS = 24 * 60 * 60 * 1000;

export function parsePlan(text) {
  if (!text) return 'none';
  let inStatus = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!inStatus) {
      if (/^##\s+Status\b/i.test(line)) inStatus = true;
      continue;
    }
    if (/^#{1,6}\s/.test(line)) break;
    if (!line) continue;
    const cleaned = line.replace(/^[*_`]+|[*_`]+$/g, '').trim();
    const known = cleaned.match(/^(IN\s+PROGRESS|COMPLETE|PENDING)\b/i);
    if (known) return known[1].replace(/\s+/g, ' ').toUpperCase();
    const first = cleaned.split(/\s+/)[0].replace(/[^\w-]/g, '').toUpperCase();
    return first || 'none';
  }
  return 'none';
}

export function countChecks(texts) {
  let open = 0;
  let done = 0;
  for (const text of texts) {
    if (!text) continue;
    for (const line of text.split(/\r?\n/)) {
      if (/^\s*- \[ \]/.test(line)) open++;
      else if (/^\s*- \[[xX]\]/.test(line)) done++;
    }
  }
  return { open, done };
}

function uniqueIds(text) {
  const seen = new Set();
  const ids = [];
  for (const match of (text || '').match(/\b[A-Z]{2,4}-\d+\b/g) || []) {
    if (!seen.has(match)) {
      seen.add(match);
      ids.push(match);
    }
  }
  return ids;
}

// Only the ## Cards section counts: ids elsewhere are often examples.
export function cardIds(planText) {
  const plan = planText || '';
  const heading = plan.match(/^##\s+Cards\b[^\n]*$/m);
  if (!heading) return [];
  const rest = plan.slice(heading.index + heading[0].length);
  const next = rest.search(/^##\s/m);
  return uniqueIds(next === -1 ? rest : rest.slice(0, next));
}

export function verdict(info, now, days) {
  const warnings = [];
  const { status, hasPlan, open, done, cards } = info;
  const cardsKnown = info.cardStateKnown !== false;

  if (!hasPlan) warnings.push('no PLAN.md');
  else if (status === 'none') warnings.push('no ## Status in PLAN.md');

  const allCardsDone =
    cards.length === 0 || (cardsKnown && cards.every((card) => card.state === 'done'));
  const isDone = status === 'COMPLETE' || (open === 0 && allCardsDone);

  if (status === 'COMPLETE') {
    if (open > 0) {
      warnings.push(
        `PLAN says COMPLETE but ${open} open item${open === 1 ? '' : 's'} remain`,
      );
    }
    if (cardsKnown) {
      const notDone = cards.filter((card) => card.state !== 'done');
      if (notDone.length) {
        warnings.push(
          `PLAN says COMPLETE but cards are not done: ${notDone.map((c) => c.id).join(', ')}`,
        );
      }
    }
  }
  if ((status === 'IN PROGRESS' || status === 'PENDING') && isDone) {
    warnings.push(`PLAN says ${status} but nothing is left`);
  }
  if (cardsKnown) {
    const missing = cards.filter((card) => card.state === 'missing').map((c) => c.id);
    if (missing.length) warnings.push(`missing cards: ${missing.join(', ')}`);
  }

  let state = 'active';
  if (isDone) state = 'done';
  else if (now - (info.lastActivity || 0) > days * DAY_MS) state = 'stale';

  return { verdict: state, warnings };
}

function formatDate(ms) {
  if (!ms) return 'none';
  const date = new Date(ms);
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

function walkMarkdown(dir) {
  const files = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...walkMarkdown(full));
    else if (entry.isFile() && entry.name.endsWith('.md')) files.push(full);
  }
  return files;
}

function gitActivity(root, slug, now) {
  const relative = `features/${slug}`;
  const dirty = execFileSync(
    'git',
    ['-C', root, 'status', '--porcelain', '--', relative],
    { encoding: 'utf8' },
  ).trim();
  if (dirty) return now;
  const output = execFileSync(
    'git',
    ['-C', root, 'log', '-1', '--format=%ct', '--', relative],
    { encoding: 'utf8' },
  ).trim();
  const seconds = Number(output);
  return Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : 0;
}

async function fetchJson(url, port) {
  const res = await fetch(url, {
    method: 'GET',
    headers: { Host: `127.0.0.1:${port}`, Accept: 'application/json' },
    signal: AbortSignal.timeout(2000),
  });
  if (res.status === 404) return { status: 404, data: null };
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return { status: res.status, data: await res.json() };
}

async function loadCardStates(ids, port) {
  const states = new Map();
  const unique = [...new Set(ids)];
  if (unique.length === 0) return { states, reachable: true };

  const cardResults = await Promise.allSettled(
    unique.map((id) =>
      fetchJson(`http://127.0.0.1:${port}/cards/${encodeURIComponent(id)}`, port),
    ),
  );

  const found = [];
  for (let i = 0; i < unique.length; i++) {
    const result = cardResults[i];
    if (result.status === 'rejected') return { states, reachable: false };
    if (result.value.status === 404) {
      states.set(unique[i], { state: 'missing', updatedAt: 0 });
    } else {
      found.push({ id: unique[i], card: result.value.data });
    }
  }

  const projects = [
    ...new Set(
      found.filter((item) => !item.card.archived).map((item) => item.card.project_id),
    ),
  ];
  const boardResults = await Promise.allSettled(
    projects.map((project) =>
      fetchJson(
        `http://127.0.0.1:${port}/projects/${encodeURIComponent(project)}`,
        port,
      ),
    ),
  );
  const boards = new Map();
  for (let i = 0; i < projects.length; i++) {
    const result = boardResults[i];
    if (result.status === 'rejected' || result.value.status === 404) {
      return { states, reachable: false };
    }
    boards.set(projects[i], result.value.data);
  }

  for (const { id, card } of found) {
    const updatedAt = Number(card.updated_at) || 0;
    if (card.archived) {
      states.set(id, { state: 'done', updatedAt });
      continue;
    }
    const board = boards.get(card.project_id);
    const column = board?.columns?.find((col) => col.id === card.column_id);
    states.set(id, { state: column?.done ? 'done' : 'open', updatedAt });
  }

  return { states, reachable: true };
}

function parseArgs(argv) {
  let repoDir = process.cwd();
  let days = 7;
  let json = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--json') json = true;
    else if (arg === '--days') {
      days = Number(argv[++i]);
      if (!Number.isFinite(days) || days <= 0) throw new Error('--days needs a positive number');
    } else if (arg.startsWith('--days=')) {
      days = Number(arg.slice('--days='.length));
      if (!Number.isFinite(days) || days <= 0) throw new Error('--days needs a positive number');
    } else if (arg.startsWith('-')) {
      throw new Error(`unknown option: ${arg}`);
    } else repoDir = arg;
  }
  return { repoDir, days, json };
}

async function main() {
  const { repoDir, days, json } = parseArgs(process.argv.slice(2));
  const now = Date.now();
  const root = execFileSync('git', ['-C', repoDir, 'rev-parse', '--show-toplevel'], {
    encoding: 'utf8',
  }).trim();
  const featuresDir = path.join(root, 'features');
  if (!existsSync(featuresDir)) {
    if (json) console.log('[]');
    return;
  }

  const folders = readdirSync(featuresDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort()
    .map((slug) => {
      const folderPath = path.join(featuresDir, slug);
      const planPath = path.join(folderPath, 'PLAN.md');
      const hasPlan = existsSync(planPath);
      const planText = hasPlan ? readFileSync(planPath, 'utf8') : '';
      const texts = walkMarkdown(folderPath).map((file) => readFileSync(file, 'utf8'));
      const { open, done } = countChecks(texts);
      return {
        slug,
        hasPlan,
        status: hasPlan ? parsePlan(planText) : 'none',
        open,
        done,
        ids: cardIds(planText),
        gitActivity: gitActivity(root, slug, now),
      };
    });

  const port = Number(process.env.MC_KANBAN_PORT) || 4317;
  const allIds = folders.flatMap((folder) => folder.ids);
  const { states, reachable } = await loadCardStates(allIds, port);
  if (!reachable) {
    console.error('Card state left out: kanban server unreachable.');
  }

  const results = folders.map((folder) => {
    const cards = folder.ids.map((id) => {
      const state = reachable ? states.get(id) : null;
      return {
        id,
        state: state?.state || 'unknown',
        updatedAt: state?.updatedAt || 0,
      };
    });
    let lastActivity = folder.gitActivity;
    if (reachable) {
      for (const card of cards) {
        if (card.updatedAt > lastActivity) lastActivity = card.updatedAt;
      }
    }
    const info = {
      status: folder.status,
      hasPlan: folder.hasPlan,
      open: folder.open,
      done: folder.done,
      cards: cards.map(({ id, state }) => ({ id, state })),
      cardStateKnown: reachable || cards.length === 0,
      lastActivity,
    };
    const { verdict: state, warnings } = verdict(info, now, days);
    return {
      slug: folder.slug,
      verdict: state,
      status: folder.status,
      open: folder.open,
      done: folder.done,
      cards: info.cards,
      cardStateKnown: info.cardStateKnown,
      lastActivity: lastActivity ? formatDate(lastActivity) : null,
      warnings,
    };
  });

  const rank = { done: 0, stale: 1, active: 2 };
  results.sort((a, b) => rank[a.verdict] - rank[b.verdict] || a.slug.localeCompare(b.slug));

  if (json) {
    console.log(JSON.stringify(results, null, 2));
    return;
  }

  const slugWidth = Math.max(16, ...results.map((item) => item.slug.length + 2));
  for (const item of results) {
    let cardText = 'no cards';
    if (item.cards.length > 0) {
      if (!item.cardStateKnown) cardText = `${item.cards.length} cards (state unknown)`;
      else {
        const openCards = item.cards.filter((card) => card.state !== 'done').length;
        cardText = `${item.cards.length} cards (${openCards} open)`;
      }
    }
    const date = item.lastActivity || 'none';
    console.log(
      `${item.slug.padEnd(slugWidth)}${item.verdict.padEnd(8)}status ${item.status}, ` +
        `${item.open} open / ${item.done} done, ${cardText}, last activity ${date}`,
    );
    for (const warning of item.warnings) console.log(`  warning: ${warning}`);
  }

  const closeOut = results
    .filter((item) => item.verdict === 'done' || item.verdict === 'stale')
    .map((item) => item.slug);
  if (closeOut.length > 0) {
    console.log(`Propose a close-out for: ${closeOut.join(', ')}`);
  }
}

// realpath, because the skill is installed through a symlink and Node
// resolves it for import.meta.url.
const isEntryPoint =
  process.argv[1] &&
  pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url;
if (isEntryPoint) {
  main().catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
}

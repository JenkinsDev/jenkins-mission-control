// Markdown replies for the MCP tools. Agents read these, so they hold what an
// agent needs and nothing else. The layout is in docs/contracts/kanban.md.

function pad(number) {
  return String(number).padStart(2, '0');
}

export function formatTime(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// Ids of the cards that still hold others up: on the board and not in a done column.
export function openCardIds(board) {
  return new Set(
    board.columns.filter((column) => !column.done).flatMap((column) => column.cards.map((card) => card.id)),
  );
}

// The cards this one needs that aren't finished.
export function waitingOn(card, board) {
  const open = openCardIds(board);
  return card.links
    .filter((link) => link.kind === 'needs' && link.from === card.id && open.has(link.to))
    .map((link) => link.to);
}

function withPartners(id, links) {
  return links
    .filter((link) => link.kind === 'with' && (link.from === id || link.to === id))
    .map((link) => (link.from === id ? link.to : link.from));
}

export function formatProjects(projects) {
  if (projects.length === 0) return 'No projects.';
  return projects
    .map((project) => {
      const count = project.cards === 1 ? '1 card' : `${project.cards} cards`;
      const folder = project.folder ? `, ${project.folder}` : '';
      return `- ${project.id} ${project.name}, ${count}${folder}`;
    })
    .join('\n');
}

function cardLine(card, board, open) {
  let line = `- ${card.id} ${card.title}`;
  if (card.priority) line += ` [${card.priority}]`;
  if (card.agent) line += ` @${card.agent}`;
  if (card.features && card.features.length > 0) line += ` (features: ${card.features.join(', ')})`;
  const needs = board.links
    .filter((link) => link.kind === 'needs' && link.from === card.id && open.has(link.to))
    .map((link) => link.to);
  const parts = [];
  if (needs.length > 0) parts.push(`needs ${needs.join(', ')}`);
  const partners = withPartners(card.id, board.links);
  if (partners.length > 0) parts.push(`goes with ${partners.join(', ')}`);
  if (parts.length > 0) line += ` ${parts.join(', ')}`;
  return line;
}

const STATE_WORDS = {
  active: 'active',
  stale: 'stale',
  nothing_left: 'nothing left',
  no_cards: 'no cards yet',
};

function featureLine(feature) {
  const open = feature.open > 0 ? `, ${feature.open} open` : '';
  return `- ${feature.slug} ${feature.title} (${STATE_WORDS[feature.state]}${open})`;
}

export function formatBoard(board, { done = false } = {}) {
  const lines = [`# ${board.project.id} ${board.project.name}`];
  if (board.project.folder) lines.push(`Folder: ${board.project.folder}`);
  if (board.project.archived) lines.push('Archived');
  const features = board.features || [];
  if (features.length > 0) {
    lines.push('', `## Features (${features.length})`);
    for (const feature of features) lines.push(featureLine(feature));
  }
  const open = openCardIds(board);
  for (const column of board.columns) {
    lines.push('');
    const count = column.cards.length;
    if (column.done && !done) {
      lines.push(`## ${column.name} (${count}, done column, not shown)`);
      continue;
    }
    lines.push(column.done ? `## ${column.name} (${count}, done column)` : `## ${column.name} (${count})`);
    for (const card of column.cards) lines.push(cardLine(card, board, open));
  }
  return lines.join('\n');
}

function noteLine(note) {
  const [first, ...rest] = note.body.split('\n');
  const head = `- ${note.author}, ${formatTime(note.created_at)}: ${first}`;
  return [head, ...rest.map((line) => `  ${line}`)].join('\n');
}

export function formatCard(card, board) {
  const column = board.columns.find((item) => item.id === card.column_id);
  const lines = [`# ${card.id} ${card.title}`];
  lines.push(`Project: ${board.project.id} ${board.project.name}`);
  if (board.project.folder) lines.push(`Folder: ${board.project.folder}`);
  lines.push(`Column: ${column ? column.name : 'none'}`);
  if (card.priority) lines.push(`Priority: ${card.priority}`);
  if (card.agent) lines.push(`Agent: ${card.agent}`);
  if (card.features && card.features.length > 0) lines.push(`Features: ${card.features.join(', ')}`);
  const waiting = waitingOn(card, board);
  if (waiting.length > 0) lines.push(`Waiting on: ${waiting.join(', ')}`);
  const needs = card.links.filter((link) => link.kind === 'needs' && link.from === card.id).map((link) => link.to);
  if (needs.length > 0) lines.push(`Needs: ${needs.join(', ')}`);
  const partners = withPartners(card.id, card.links);
  if (partners.length > 0) lines.push(`Goes with: ${partners.join(', ')}`);
  const neededBy = card.links.filter((link) => link.kind === 'needs' && link.to === card.id).map((link) => link.from);
  if (neededBy.length > 0) lines.push(`Needed by: ${neededBy.join(', ')}`);
  if (card.archived) lines.push('Archived');
  lines.push(`rev: ${card.rev}`);
  if (card.description) lines.push('', card.description);
  if (card.notes.length > 0) {
    lines.push('', `## Notes (${card.notes.length})`);
    for (const note of card.notes) lines.push(noteLine(note));
  }
  return lines.join('\n');
}

export function formatOpenDecisions(decisions) {
  if (decisions.length === 0) return '';
  const lines = ['Your open decisions:'];
  for (const decision of decisions.slice(0, 5)) {
    lines.push(`- #${decision.id} ${decision.title}`);
  }
  if (decisions.length > 5) lines.push(`and ${decisions.length - 5} more`);
  return lines.join('\n');
}

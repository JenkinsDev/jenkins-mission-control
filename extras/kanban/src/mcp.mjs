import { KanbanError } from './errors.mjs';
import { formatBoard, formatCard, formatChecklist, formatOpenDecisions, formatProjects } from './format.mjs';
import {
  agentValue,
  cardTitle,
  description as descriptionValue,
  invalid,
  isPlainObject,
  itemNote,
  itemState,
  itemsList,
  noteAuthor,
  noteBody,
  PRIORITIES,
  priorityValue,
  validateArgs,
} from './validate.mjs';

export const INSTRUCTIONS =
  "Kanban boards for this machine's projects. Cards are named like MC-12. When you work from a card, call start_card before you begin and finish_card when the work is done, giving your $HC_TERMINAL_ID as the agent. Add a note with add_note when you are blocked. Check \"Waiting on\" in the card for cards that should be finished first. When the user needs to know something or has to decide something and you are carrying on, post it with post_callout. When you make a features/<slug>/ folder, record it with create_feature and give its cards that slug. Give a card its steps and checks as items when you create it, and tick each one with check_item as you go: finish_card is refused while any item is open.";

const SUPPORTED_PROTOCOL_VERSIONS = [
  '2025-11-25',
  '2025-06-18',
  '2025-03-26',
  '2024-11-05',
];
const DEFAULT_PROTOCOL_VERSION = '2025-06-18';

const MAX_GET_CARDS = 20;
const MAX_CREATE_CARDS = 30;

function columnRefSchema(description = 'Column name, matched without case, or numeric id.') {
  return {
    type: ['string', 'integer'],
    description,
  };
}

const CARD_ID = { type: 'string', description: 'Card id, for example MC-12.' };
const AGENT = { type: 'string', description: 'Your hc terminal address ($HC_TERMINAL_ID).' };
const PROJECT_ID = { type: 'string', description: 'Project id, for example MC.' };
const FEATURE_SLUG = {
  type: 'string',
  description: 'The feature slug: its folder name under features/, for example phone-backgrounds.',
};
const CARD_FEATURES = {
  type: 'array',
  items: { type: 'string' },
  description: 'Slugs of features in the same project the card belongs to, up to 10.',
};
const ITEM_KIND = {
  type: 'string',
  enum: ['todo', 'check', 'human_check'],
  description: 'todo for a step of the work, check for an agent verification, human_check for a check the user does.',
};
const ITEMS_INPUT = {
  type: 'array',
  description: 'Checklist items in order, 1 to 50.',
  items: {
    type: 'object',
    properties: {
      text: { type: 'string', description: 'What the item is.' },
      kind: ITEM_KIND,
    },
    required: ['text'],
    additionalProperties: false,
  },
};

function finishedFeatureLine(slug) {
  return `That was the last open card of ${slug}. Propose a close-out of features/${slug}/ to the user, and archive the feature with archive_feature when it's done.`;
}

const LINK_PROPERTIES = {
  card: CARD_ID,
  kind: {
    type: 'string',
    enum: ['needs', 'goes_with'],
    description: 'needs: card waits for other. goes_with: the two are finished together.',
  },
  other: { type: 'string', description: 'The other card id, in the same project.' },
};

function linkKindOf(kind) {
  if (kind === 'needs') return 'needs';
  if (kind === 'goes_with') return 'with';
  return invalid('kind must be needs or goes_with.');
}

function resolveColumn(board, ref) {
  if (typeof ref === 'number') {
    const column = board.columns.find((item) => item.id === ref);
    if (!column) {
      throw new KanbanError(
        'not_found',
        `Column ${ref} was not found in project ${board.project.id}.`,
      );
    }
    return column;
  }
  const text = ref.trim();
  if (/^\d+$/.test(text)) {
    const byId = board.columns.find((item) => item.id === Number(text));
    if (byId) return byId;
  }
  const byName = board.columns.find(
    (item) => item.name.toLowerCase() === text.toLowerCase(),
  );
  if (!byName) {
    throw new KanbanError(
      'not_found',
      `Column "${ref}" was not found in project ${board.project.id}.`,
    );
  }
  return byName;
}

function showCard(store, id) {
  const card = store.getCard(id);
  return formatCard(card, store.getBoard(card.project_id));
}

// The checks start_card and finish_card share. They run before any change, so a
// refusal leaves the card as it was.
function checkWork(store, args) {
  const card = store.getCard(args.card);
  const board = store.getBoard(card.project_id);
  if (board.project.archived) {
    throw new KanbanError('conflict', `Project ${board.project.id} is archived. Unarchive it before changing it.`);
  }
  if (card.archived) {
    throw new KanbanError('conflict', `Card ${card.id} is archived. Unarchive it before working on it.`);
  }
  const agent = agentValue(args.agent);
  if (agent.length === 0) invalid('Agent cannot be empty.');
  noteAuthor(agent);
  noteBody(args.note);
  if (card.agent && card.agent !== agent) {
    throw new KanbanError('conflict', `${card.id} is claimed by ${card.agent}. Use claim_card to take it over.`);
  }
  const column = args.column === undefined ? undefined : resolveColumn(board, args.column);
  return { card, board, agent, column };
}

function moveIfNeeded(store, card, column, actor) {
  if (!column || column.id === card.column_id) return null;
  store.moveCard(card.id, { column_id: column.id }, { actor });
  return `moved to ${column.name}`;
}

// Checks one create_cards item and returns what to create. Nothing is created here.
function checkNewCard(store, item, index, board) {
  const where = `cards[${index + 1}]`;
  if (!isPlainObject(item)) invalid(`${where} must be an object.`);
  const allowed = new Set(['title', 'description', 'priority', 'column', 'needs', 'features', 'items']);
  for (const key of Object.keys(item)) {
    if (!allowed.has(key)) invalid(`Unknown field "${key}" in ${where}.`);
  }
  if (!('title' in item)) invalid(`${where} needs a title.`);
  const input = { title: cardTitle(item.title) };
  if (item.description !== undefined) input.description = descriptionValue(item.description);
  if (item.priority !== undefined) input.priority = priorityValue(item.priority);
  let column = board.columns[0];
  if (item.column !== undefined) {
    if (typeof item.column !== 'string' && !Number.isInteger(item.column)) {
      invalid(`${where}.column must be a column name or id.`);
    }
    column = resolveColumn(board, item.column);
  }
  if (!column) throw new KanbanError('not_found', `Project ${board.project.id} has no columns.`);
  const needs = [];
  if (item.needs !== undefined) {
    if (!Array.isArray(item.needs)) invalid(`${where}.needs must be a list.`);
    for (const ref of item.needs) {
      if (Number.isInteger(ref)) {
        if (ref < 1 || ref > index) {
          invalid(`${where}.needs can only point at an earlier card of this call, 1 to ${index}.`);
        }
      } else if (typeof ref !== 'string') {
        invalid(`${where}.needs takes card ids and positions in this call.`);
      }
      if (!needs.some((one) => String(one).toLowerCase() === String(ref).toLowerCase())) needs.push(ref);
    }
  }
  const features =
    item.features === undefined ? null : store.checkCardFeatures(board.project.id, item.features);
  if (item.items !== undefined) {
    itemsList(item.items);
    input.items = item.items;
  }
  return { input, column, needs, features };
}

export const TOOLS = [
  {
    name: 'list_projects',
    description: 'List the unarchived projects with their card counts.',
    annotations: { readOnlyHint: true },
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    handler(store) {
      return formatProjects(store.listProjects().projects);
    },
  },
  {
    name: 'get_board',
    description: "Return a project's board with its columns, cards, priorities and links, leaving out the cards in done columns unless done is true.",
    annotations: { readOnlyHint: true },
    inputSchema: {
      type: 'object',
      properties: {
        project: { type: 'string', description: 'Project id, for example MC.' },
        done: { type: 'boolean', description: 'Also list the cards in done columns.' },
      },
      required: ['project'],
      additionalProperties: false,
    },
    handler(store, args) {
      return formatBoard(store.getBoard(args.project), { done: args.done === true });
    },
  },
  {
    name: 'get_card',
    description: 'Return one card, or several, with notes, links, column, rev and the unfinished cards each waits on.',
    annotations: { readOnlyHint: true },
    inputSchema: {
      type: 'object',
      properties: {
        card: CARD_ID,
        cards: {
          type: 'array',
          items: { type: 'string' },
          description: `Several card ids, up to ${MAX_GET_CARDS}. Give this or card.`,
        },
      },
      additionalProperties: false,
    },
    handler(store, args) {
      if (('card' in args) === ('cards' in args)) invalid('get_card needs exactly one of card and cards.');
      if ('card' in args) return showCard(store, args.card);
      const ids = args.cards;
      if (ids.length < 1 || ids.length > MAX_GET_CARDS) {
        invalid(`cards must list 1 to ${MAX_GET_CARDS} card ids.`);
      }
      if (ids.some((id) => typeof id !== 'string')) invalid('cards must list card ids as strings.');
      return ids.map((id) => showCard(store, id)).join('\n\n---\n\n');
    },
  },
  {
    name: 'create_card',
    description: 'Create a card in a project column.',
    inputSchema: {
      type: 'object',
      properties: {
        project: { type: 'string', description: 'Project id, for example MC.' },
        title: { type: 'string', description: 'Card title.' },
        column: columnRefSchema(),
        description: { type: 'string', description: 'Card description.' },
        priority: { type: 'string', enum: PRIORITIES, description: 'Card priority.' },
        features: CARD_FEATURES,
        items: ITEMS_INPUT,
      },
      required: ['project', 'title'],
      additionalProperties: false,
    },
    handler(store, args) {
      const board = store.getBoard(args.project);
      const column =
        args.column === undefined
          ? board.columns[0]
          : resolveColumn(board, args.column);
      if (!column) {
        throw new KanbanError('not_found', `Project ${board.project.id} has no columns.`);
      }
      const input = { title: args.title };
      if (args.description !== undefined) input.description = args.description;
      if (args.priority !== undefined) input.priority = args.priority;
      if (args.items !== undefined) input.items = args.items;
      if (args.features !== undefined) store.checkCardFeatures(board.project.id, args.features);
      const card = store.createCard(column.id, input);
      if (args.features !== undefined) store.updateCard(card.id, { features: args.features });
      return `Created ${card.id} in ${column.name}.`;
    },
  },
  {
    name: 'create_cards',
    description: 'Create several cards in a project at once, with the needs links between them.',
    inputSchema: {
      type: 'object',
      properties: {
        project: { type: 'string', description: 'Project id, for example MC.' },
        cards: {
          type: 'array',
          description: `The cards to create, in order, up to ${MAX_CREATE_CARDS}.`,
          items: {
            type: 'object',
            properties: {
              title: { type: 'string', description: 'Card title.' },
              description: { type: 'string', description: 'Card description.' },
              priority: { type: 'string', enum: PRIORITIES, description: 'Card priority.' },
              column: columnRefSchema('Column name or id. Defaults to the first column.'),
              needs: {
                type: 'array',
                items: { type: ['string', 'integer'] },
                description: 'Cards this one waits on: an existing card id, or the 1-based position of an earlier card in this list.',
              },
              features: CARD_FEATURES,
              items: ITEMS_INPUT,
            },
            required: ['title'],
            additionalProperties: false,
          },
        },
      },
      required: ['project', 'cards'],
      additionalProperties: false,
    },
    handler(store, args) {
      const board = store.getBoard(args.project);
      if (board.project.archived) {
        throw new KanbanError('conflict', `Project ${board.project.id} is archived. Unarchive it before changing it.`);
      }
      if (args.cards.length < 1 || args.cards.length > MAX_CREATE_CARDS) {
        invalid(`cards must list 1 to ${MAX_CREATE_CARDS} cards.`);
      }
      const plans = args.cards.map((item, index) => checkNewCard(store, item, index, board));
      for (const plan of plans) {
        plan.needs = plan.needs.map((ref) => {
          if (typeof ref === 'number') return ref;
          const other = store.getCard(ref);
          if (other.project_id !== board.project.id) invalid(`${other.id} is in another project.`);
          if (other.archived) invalid(`${other.id} is archived.`);
          return other.id;
        });
      }

      const created = [];
      const lines = [];
      try {
        for (const plan of plans) {
          const card = store.createCard(plan.column.id, plan.input);
          created.push(card.id);
          if (plan.features) store.updateCard(card.id, { features: plan.features });
          lines.push(`- ${card.id} ${card.title} (${plan.column.name})`);
        }
        plans.forEach((plan, index) => {
          for (const ref of plan.needs) {
            const to = typeof ref === 'number' ? created[ref - 1] : ref;
            store.addLink({ kind: 'needs', from: created[index], to });
            lines.push(`- ${created[index]} needs ${to}`);
          }
        });
      } catch (err) {
        if (created.length === 0 || !(err instanceof KanbanError)) throw err;
        throw new KanbanError(err.code, `Created ${created.join(', ')}. Then: ${err.message}`);
      }
      return lines.join('\n');
    },
  },
  {
    name: 'add_items',
    description: "Add checklist items to the end of a card's list.",
    inputSchema: {
      type: 'object',
      properties: {
        card: CARD_ID,
        items: ITEMS_INPUT,
      },
      required: ['card', 'items'],
      additionalProperties: false,
    },
    handler(store, args) {
      const card = store.addItems(args.card, { items: args.items });
      const count = args.items.length;
      const noun = count === 1 ? 'item' : 'items';
      return `Added ${count} ${noun} to ${card.id}.\n\n${formatChecklist(card.items)}`;
    },
  },
  {
    name: 'check_item',
    description: "Tick, skip or reopen one checklist item of a card. Tick a human check only when the user told you to do it.",
    inputSchema: {
      type: 'object',
      properties: {
        card: CARD_ID,
        item: { type: 'integer', description: 'The item number.' },
        agent: AGENT,
        state: {
          type: 'string',
          enum: ['done', 'skipped', 'open'],
          description: 'done when left out, skipped, or open to reopen it.',
        },
        note: { type: 'string', description: 'How it was verified, or why it is skipped.' },
      },
      required: ['card', 'item', 'agent'],
      additionalProperties: false,
    },
    handler(store, args) {
      const agent = agentValue(args.agent);
      if (agent.length === 0) invalid('Agent cannot be empty.');
      noteAuthor(agent);
      const state = args.state === undefined ? 'done' : itemState(args.state);
      const card = store.getCard(args.card);
      const item = card.items.find((entry) => entry.id === args.item);
      if (!item) {
        throw new KanbanError('not_found', `Item ${args.item} was not found on ${card.id}.`);
      }
      const note = args.note === undefined ? undefined : itemNote(args.note);
      const lineFor = (shownCard) => {
        const total = shownCard.items.length;
        const done = shownCard.items.filter((entry) => entry.state !== 'open').length;
        const phrase = state === 'done' ? 'is done.' : state === 'skipped' ? 'is skipped.' : 'is open again.';
        return `${shownCard.id} item ${item.id} ${phrase} ${done} of ${total} done.`;
      };
      if (item.state === state) return lineFor(card);
      if (state === 'skipped' && (note === undefined || note === null)) {
        invalid(`Say why item ${item.id} is skipped in note.`);
      }
      if (
        state === 'done' &&
        (item.kind === 'check' || item.kind === 'human_check') &&
        (note === undefined || note === null)
      ) {
        invalid(`Item ${item.id} is a check. Say how you verified it in note.`);
      }
      const patch = { state };
      if (state !== 'open' && note !== undefined) patch.note = note;
      const updated = store.updateItem(item.id, patch, { actor: agent });
      return lineFor(updated);
    },
  },
  {
    name: 'update_card',
    description: "Change a card's title or description.",
    inputSchema: {
      type: 'object',
      properties: {
        card: CARD_ID,
        rev: { type: 'integer', description: 'The card rev you read.' },
        title: { type: 'string', description: 'New title.' },
        description: { type: 'string', description: 'New description.' },
      },
      required: ['card', 'rev'],
      additionalProperties: false,
    },
    handler(store, args) {
      if (!('title' in args) && !('description' in args)) {
        invalid('update_card needs at least one of title and description.');
      }
      const patch = { rev: args.rev };
      if ('title' in args) patch.title = args.title;
      if ('description' in args) patch.description = args.description;
      const card = store.updateCard(args.card, patch);
      return `Updated ${card.id} (rev ${card.rev}).`;
    },
  },
  {
    name: 'move_card',
    description: 'Move a card to a column, optionally at a position.',
    inputSchema: {
      type: 'object',
      properties: {
        card: CARD_ID,
        column: columnRefSchema(),
        position: { type: 'integer', description: 'Zero-based position in the column.' },
      },
      required: ['card', 'column'],
      additionalProperties: false,
    },
    handler(store, args) {
      const card = store.getCard(args.card);
      const board = store.getBoard(card.project_id);
      const column = resolveColumn(board, args.column);
      const input = { column_id: column.id };
      if (args.position !== undefined) input.position = args.position;
      const moved = store.moveCard(card.id, input);
      return `Moved ${moved.id} to ${column.name}.`;
    },
  },
  {
    name: 'add_note',
    description: 'Add a note to a card.',
    inputSchema: {
      type: 'object',
      properties: {
        card: CARD_ID,
        body: { type: 'string', description: 'Note text.' },
        author: { type: 'string', description: 'Note author.' },
      },
      required: ['card', 'body', 'author'],
      additionalProperties: false,
    },
    handler(store, args) {
      const card = store.getCard(args.card);
      store.addNote(card.id, { author: args.author, body: args.body });
      return `Added a note to ${card.id}.`;
    },
  },
  {
    name: 'claim_card',
    description: 'Set the agent working on a card.',
    inputSchema: {
      type: 'object',
      properties: {
        card: CARD_ID,
        agent: AGENT,
      },
      required: ['card', 'agent'],
      additionalProperties: false,
    },
    handler(store, args) {
      const card = store.updateCard(args.card, { agent: args.agent }, { actor: args.agent });
      return card.agent ? `${card.id} is claimed by ${card.agent}.` : `${card.id} has no agent.`;
    },
  },
  {
    name: 'release_card',
    description: 'Clear the agent working on a card.',
    inputSchema: {
      type: 'object',
      properties: {
        card: CARD_ID,
      },
      required: ['card'],
      additionalProperties: false,
    },
    handler(store, args) {
      const card = store.updateCard(args.card, { agent: null });
      return `Released ${card.id}.`;
    },
  },
  {
    name: 'start_card',
    description: 'Start work on a card in one call: claim it, move it to In progress or the column given, add a starting note, and return the card.',
    inputSchema: {
      type: 'object',
      properties: {
        card: CARD_ID,
        agent: AGENT,
        note: { type: 'string', description: 'What you are about to do.' },
        column: columnRefSchema('Column to move to. Defaults to a column named In progress.'),
      },
      required: ['card', 'agent', 'note'],
      additionalProperties: false,
    },
    handler(store, args) {
      const { card, board, agent, column } = checkWork(store, args);
      const target =
        column || board.columns.find((item) => item.name.toLowerCase() === 'in progress');
      store.updateCard(card.id, { agent }, { actor: agent });
      const steps = [`claimed by ${agent}`];
      const moved = moveIfNeeded(store, card, target, agent);
      if (moved) steps.push(moved);
      store.addNote(card.id, { author: agent, body: args.note });
      steps.push('note added');
      return `Started ${card.id}: ${steps.join(', ')}.\n\n${showCard(store, card.id)}\n\nPost a callout with post_callout when the user needs to know or decide something while you carry on.`;
    },
  },
  {
    name: 'finish_card',
    description: "Finish a card in one call: add a closing note, move it to the project's done column or the column given, and release it.",
    inputSchema: {
      type: 'object',
      properties: {
        card: CARD_ID,
        agent: AGENT,
        note: { type: 'string', description: 'What was done, and anything left over.' },
        column: columnRefSchema('Column to move to. Defaults to the first done column.'),
      },
      required: ['card', 'agent', 'note'],
      additionalProperties: false,
    },
    handler(store, args) {
      const { card, board, agent, column } = checkWork(store, args);
      const target = column || board.columns.find((item) => item.done);
      if (!target) {
        invalid(`Project ${board.project.id} has no done column. Name one with column.`);
      }
      const openItems = card.items.filter((item) => item.state === 'open');
      if (openItems.length > 0) {
        const ids = openItems.map((item) => item.id).join(', ');
        const onlyHuman = openItems.every((item) => item.kind === 'human_check');
        if (onlyHuman) {
          throw new KanbanError(
            'conflict',
            `${card.id} can't be finished: it waits for the user's checks (${ids}). Add a note saying what to look at, post a callout with post_callout on this card so the user sees it, and release the card with release_card. Tick them yourself only if the user told you to.`,
          );
        }
        const count = openItems.length === 1 ? '1 item is open' : `${openItems.length} items are open`;
        throw new KanbanError(
          'conflict',
          `${card.id} can't be finished: ${count} (${ids}). Tick each one with check_item, or skip it with a reason, then call finish_card again.`,
        );
      }
      store.addNote(card.id, { author: agent, body: args.note });
      const steps = ['note added'];
      const moved = moveIfNeeded(store, card, target, agent);
      if (moved) steps.push(moved);
      if (card.agent) {
        store.updateCard(card.id, { agent: null }, { actor: agent });
        steps.push('released');
      }
      const head = `Finished ${card.id}: ${steps.join(', ')}.`;
      const finished = store
        .getBoard(card.project_id)
        .features.filter((feature) => feature.state === 'nothing_left' && card.features.includes(feature.slug))
        .map((feature) => finishedFeatureLine(feature.slug));
      return finished.length > 0 ? `${head}\n\n${finished.join('\n')}` : head;
    },
  },
  {
    name: 'set_priority',
    description: "Set a card's priority.",
    inputSchema: {
      type: 'object',
      properties: {
        card: CARD_ID,
        priority: {
          type: 'string',
          enum: [...PRIORITIES, 'none'],
          description: 'The priority, or none to clear it.',
        },
      },
      required: ['card', 'priority'],
      additionalProperties: false,
    },
    handler(store, args) {
      const card = store.updateCard(args.card, {
        priority: args.priority === 'none' ? null : args.priority,
      });
      return card.priority ? `${card.id} priority is ${card.priority}.` : `${card.id} has no priority.`;
    },
  },
  {
    name: 'link_cards',
    description: 'Link two cards of a project: one needs the other, or they go together.',
    inputSchema: {
      type: 'object',
      properties: LINK_PROPERTIES,
      required: ['card', 'kind', 'other'],
      additionalProperties: false,
    },
    handler(store, args) {
      const kind = linkKindOf(args.kind);
      const card = store.getCard(args.card);
      const other = store.getCard(args.other);
      store.addLink({ kind, from: card.id, to: other.id });
      return kind === 'needs' ? `${card.id} now needs ${other.id}.` : `${card.id} now goes with ${other.id}.`;
    },
  },
  {
    name: 'unlink_cards',
    description: 'Remove a link between two cards.',
    inputSchema: {
      type: 'object',
      properties: LINK_PROPERTIES,
      required: ['card', 'kind', 'other'],
      additionalProperties: false,
    },
    handler(store, args) {
      const kind = linkKindOf(args.kind);
      const card = store.getCard(args.card);
      const other = store.getCard(args.other);
      const link = card.links.find(
        (item) =>
          item.kind === kind &&
          ((item.from === card.id && item.to === other.id) ||
            (kind === 'with' && item.from === other.id && item.to === card.id)),
      );
      if (!link) {
        throw new KanbanError('not_found', `${card.id} and ${other.id} are not linked that way.`);
      }
      store.removeLink(link.id);
      return kind === 'needs'
        ? `${card.id} no longer needs ${other.id}.`
        : `${card.id} no longer goes with ${other.id}.`;
    },
  },
  {
    name: 'archive_card',
    description: 'Archive a card.',
    inputSchema: {
      type: 'object',
      properties: {
        card: CARD_ID,
      },
      required: ['card'],
      additionalProperties: false,
    },
    handler(store, args) {
      const card = store.updateCard(args.card, { archived: true });
      return `Archived ${card.id}.`;
    },
  },
  {
    name: 'create_feature',
    description: 'Record a feature of a project when you make its features/<slug>/ folder, so cards can be linked to it.',
    inputSchema: {
      type: 'object',
      properties: {
        project: PROJECT_ID,
        slug: FEATURE_SLUG,
        title: { type: 'string', description: 'A short title for the feature.' },
      },
      required: ['project', 'slug', 'title'],
      additionalProperties: false,
    },
    handler(store, args) {
      const feature = store.createFeature(args.project, { slug: args.slug, title: args.title });
      const board = store.getBoard(args.project);
      return `Created feature ${feature.slug} in ${board.project.id}.`;
    },
  },
  {
    name: 'archive_feature',
    description: "Archive a feature once its close-out is done. Its cards keep their links but stop showing it.",
    inputSchema: {
      type: 'object',
      properties: {
        project: PROJECT_ID,
        slug: FEATURE_SLUG,
      },
      required: ['project', 'slug'],
      additionalProperties: false,
    },
    handler(store, args) {
      const board = store.getBoard(args.project, { archived: true });
      const slug = args.slug.trim();
      const archived = board.archived_features.find((item) => item.slug === slug);
      if (archived) return `Feature ${slug} is already archived.`;
      const feature = board.features.find((item) => item.slug === slug);
      if (!feature) {
        throw new KanbanError('not_found', `Feature ${slug} was not found in project ${board.project.id}.`);
      }
      store.updateFeature(feature.id, { archived: true });
      return `Archived feature ${feature.slug}.`;
    },
  },
  {
    name: 'set_card_features',
    description: "Set the features a card belongs to. The list replaces the card's features; an empty list clears them.",
    inputSchema: {
      type: 'object',
      properties: {
        card: CARD_ID,
        features: CARD_FEATURES,
      },
      required: ['card', 'features'],
      additionalProperties: false,
    },
    handler(store, args) {
      const card = store.updateCard(args.card, { features: args.features });
      return card.features.length > 0
        ? `${card.id} is in ${card.features.join(', ')}.`
        : `${card.id} is in no features.`;
    },
  },
  {
    name: 'post_callout',
    description: 'Post a callout to the user and carry on: a note they should know about, or a decision only they can settle. Routine progress is not a callout.',
    inputSchema: {
      type: 'object',
      properties: {
        agent: AGENT,
        kind: {
          type: 'string',
          enum: ['note', 'decision'],
          description: 'note for something the user should know. decision for something only the user can settle; post one per decision.',
        },
        title: { type: 'string', description: 'One line that makes sense without the chat.' },
        body: { type: 'string', description: 'The detail in Markdown. For a decision: what each option means and what it blocks.' },
        card: CARD_ID,
        options: {
          type: 'array',
          items: { type: 'string' },
          description: 'For a decision: the 2 to 6 choices the user picks from. Give the choices here and do not repeat them in the body.',
        },
        multiple: {
          type: 'boolean',
          description: 'For a decision with options: true when the user can pick more than one of them.',
        },
      },
      required: ['agent', 'kind', 'title'],
      additionalProperties: false,
    },
    handler(store, args) {
      const input = { agent: args.agent, kind: args.kind, title: args.title };
      if (args.body !== undefined) input.body = args.body;
      if (args.card !== undefined) input.card = args.card;
      if (args.options !== undefined) input.options = args.options;
      if (args.multiple !== undefined) input.multiple = args.multiple;
      const callout = store.addCallout(input);
      const open = store
        .listCallouts({ agent: callout.agent, pending: true, limit: 500 })
        .filter((item) => item.kind === 'decision' && item.closed_at === null)
        .reverse();
      const head = `Posted ${callout.kind} #${callout.id}.`;
      const list = formatOpenDecisions(open);
      return list ? `${head}\n\n${list}` : head;
    },
  },
  {
    name: 'close_callout',
    description: 'Close a decision callout the user answered in the chat.',
    inputSchema: {
      type: 'object',
      properties: {
        callout: { type: 'integer', description: 'Callout number.' },
      },
      required: ['callout'],
      additionalProperties: false,
    },
    handler(store, args) {
      const callout = store.getCallout(args.callout);
      if (callout.kind === 'note') {
        invalid(`Callout ${callout.id} is a note. Only decisions are closed.`);
      }
      if (callout.closed_at !== null) return `#${callout.id} is already closed.`;
      store.updateCallout(callout.id, { closed: true });
      return `Closed #${callout.id}.`;
    },
  },
];

const TOOLS_BY_NAME = new Map(TOOLS.map((tool) => [tool.name, tool]));

function rpcResult(id, result) {
  return { jsonrpc: '2.0', id, result };
}

function rpcError(id, code, message) {
  return { jsonrpc: '2.0', id, error: { code, message } };
}

function callTool(store, params) {
  try {
    const tool = TOOLS_BY_NAME.get(params.name);
    if (!tool) invalid(`Unknown tool "${params.name}".`);
    const args = validateArgs(tool.inputSchema, params.arguments);
    const text = tool.handler(store, args);
    return { content: [{ type: 'text', text }] };
  } catch (err) {
    if (err instanceof KanbanError) {
      return {
        content: [{ type: 'text', text: err.message }],
        isError: true,
      };
    }
    console.error(err);
    return {
      content: [{ type: 'text', text: 'Something went wrong on the kanban server.' }],
      isError: true,
    };
  }
}

export function createMcpHandler(store, { version }) {
  function processMessage(message) {
    if (!isPlainObject(message)) return rpcError(null, -32600, 'Invalid Request.');
    if (message.jsonrpc !== '2.0' || typeof message.method !== 'string') {
      return rpcError(null, -32600, 'Invalid Request.');
    }
    const hasId = 'id' in message && message.id !== undefined;
    if (hasId && !['string', 'number'].includes(typeof message.id) && message.id !== null) {
      return rpcError(null, -32600, 'Invalid Request.');
    }
    if (
      'params' in message &&
      message.params !== undefined &&
      !isPlainObject(message.params) &&
      !Array.isArray(message.params)
    ) {
      return rpcError(hasId ? message.id : null, -32600, 'Invalid Request.');
    }
    if (!hasId) return null;

    const { id, method } = message;
    if (method === 'initialize') {
      const requested = isPlainObject(message.params) ? message.params.protocolVersion : undefined;
      const protocolVersion = SUPPORTED_PROTOCOL_VERSIONS.includes(requested)
        ? requested
        : DEFAULT_PROTOCOL_VERSION;
      return rpcResult(id, {
        protocolVersion,
        capabilities: { tools: {} },
        serverInfo: { name: 'mc-kanban', version },
        instructions: INSTRUCTIONS,
      });
    }
    if (method === 'notifications/initialized') return rpcResult(id, {});
    if (method === 'ping') return rpcResult(id, {});
    if (method === 'tools/list') return rpcResult(id, { tools: TOOLS.map(stripHandlers) });
    if (method === 'tools/call') {
      if (!isPlainObject(message.params) || typeof message.params.name !== 'string') {
        return rpcError(id, -32602, 'Invalid params.');
      }
      return rpcResult(id, callTool(store, message.params));
    }
    return rpcError(id, -32601, 'Method not found.');
  }

  return function handleMcpBody(body) {
    if (Array.isArray(body)) {
      if (body.length === 0) {
        return { status: 200, body: [rpcError(null, -32600, 'Invalid Request.')] };
      }
      const responses = [];
      for (const item of body) {
        const response = processMessage(item);
        if (response) responses.push(response);
      }
      if (responses.length === 0) return { status: 202 };
      return { status: 200, body: responses };
    }
    const response = processMessage(body);
    if (!response) return { status: 202 };
    return { status: 200, body: response };
  };
}

function stripHandlers(tool) {
  const { handler, ...spec } = tool;
  return spec;
}

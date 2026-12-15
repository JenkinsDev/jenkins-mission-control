import { KanbanError } from './errors.mjs';
import { invalid, isPlainObject, validateArgs } from './validate.mjs';

export const INSTRUCTIONS =
  "Kanban boards for this machine's projects. Cards are named like MC-12. Read a card before you change it. Add a note to a card when you start, when you finish and when you are blocked.";

const SUPPORTED_PROTOCOL_VERSIONS = [
  '2025-11-25',
  '2025-06-18',
  '2025-03-26',
  '2024-11-05',
];
const DEFAULT_PROTOCOL_VERSION = '2025-06-18';

function columnRefSchema(description = 'Column name, matched without case, or numeric id.') {
  return {
    type: ['string', 'integer'],
    description,
  };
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
      const { projects } = store.listProjects();
      return {
        projects: projects.map((project) => ({
          id: project.id,
          name: project.name,
          folder: project.folder,
          cards: project.cards,
        })),
      };
    },
  },
  {
    name: 'get_board',
    description: "Return a project's board with its columns and cards.",
    annotations: { readOnlyHint: true },
    inputSchema: {
      type: 'object',
      properties: {
        project: { type: 'string', description: 'Project id, for example MC.' },
      },
      required: ['project'],
      additionalProperties: false,
    },
    handler(store, args) {
      return store.getBoard(args.project);
    },
  },
  {
    name: 'get_card',
    description: 'Return a card with its notes, project and column.',
    annotations: { readOnlyHint: true },
    inputSchema: {
      type: 'object',
      properties: {
        card: { type: 'string', description: 'Card id, for example MC-12.' },
      },
      required: ['card'],
      additionalProperties: false,
    },
    handler(store, args) {
      const card = store.getCard(args.card);
      const board = store.getBoard(card.project_id);
      const column = board.columns.find((item) => item.id === card.column_id);
      return {
        ...card,
        project: {
          id: board.project.id,
          name: board.project.name,
          folder: board.project.folder,
        },
        column: column ? column.name : null,
      };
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
      return store.createCard(column.id, input);
    },
  },
  {
    name: 'update_card',
    description: "Change a card's title or description.",
    inputSchema: {
      type: 'object',
      properties: {
        card: { type: 'string', description: 'Card id, for example MC-12.' },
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
      return store.updateCard(args.card, patch);
    },
  },
  {
    name: 'move_card',
    description: 'Move a card to a column, optionally at a position.',
    inputSchema: {
      type: 'object',
      properties: {
        card: { type: 'string', description: 'Card id, for example MC-12.' },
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
      return store.moveCard(card.id, input);
    },
  },
  {
    name: 'add_note',
    description: 'Add a note to a card.',
    inputSchema: {
      type: 'object',
      properties: {
        card: { type: 'string', description: 'Card id, for example MC-12.' },
        body: { type: 'string', description: 'Note text.' },
        author: { type: 'string', description: 'Note author.' },
      },
      required: ['card', 'body', 'author'],
      additionalProperties: false,
    },
    handler(store, args) {
      return store.addNote(args.card, { author: args.author, body: args.body });
    },
  },
  {
    name: 'claim_card',
    description: 'Set the agent working on a card.',
    inputSchema: {
      type: 'object',
      properties: {
        card: { type: 'string', description: 'Card id, for example MC-12.' },
        agent: { type: 'string', description: 'Your hc terminal address.' },
      },
      required: ['card', 'agent'],
      additionalProperties: false,
    },
    handler(store, args) {
      return store.updateCard(args.card, { agent: args.agent });
    },
  },
  {
    name: 'release_card',
    description: 'Clear the agent working on a card.',
    inputSchema: {
      type: 'object',
      properties: {
        card: { type: 'string', description: 'Card id, for example MC-12.' },
      },
      required: ['card'],
      additionalProperties: false,
    },
    handler(store, args) {
      return store.updateCard(args.card, { agent: null });
    },
  },
  {
    name: 'archive_card',
    description: 'Archive a card.',
    inputSchema: {
      type: 'object',
      properties: {
        card: { type: 'string', description: 'Card id, for example MC-12.' },
      },
      required: ['card'],
      additionalProperties: false,
    },
    handler(store, args) {
      return store.updateCard(args.card, { archived: true });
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
    const value = tool.handler(store, args);
    return {
      content: [{ type: 'text', text: JSON.stringify(value) }],
      structuredContent: value,
    };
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

import { KanbanError } from './errors.mjs';

export const BODY_LIMIT = 256 * 1024;

export function invalid(message) {
  throw new KanbanError('invalid', message);
}

export function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function requireObject(value, what = 'Request body') {
  if (!isPlainObject(value)) invalid(`${what} must be a JSON object.`);
  return value;
}

export function checkFields(obj, allowed, what = 'Request body') {
  const ok = new Set(allowed);
  for (const key of Object.keys(obj)) {
    if (!ok.has(key)) invalid(`Unknown field "${key}" in ${what.toLowerCase()}.`);
  }
}

function string(value, field) {
  if (typeof value !== 'string') invalid(`${field} must be a string.`);
  return value;
}

function singleLine(value, field) {
  if (/[\r\n]/.test(value)) invalid(`${field} must be on one line.`);
  return value;
}

export function projectName(value) {
  const text = singleLine(string(value, 'Project name').trim(), 'Project name');
  if (text.length < 1 || text.length > 80) invalid('Project name must be 1 to 80 characters.');
  return text;
}

export function columnName(value) {
  const text = singleLine(string(value, 'Column name').trim(), 'Column name');
  if (text.length < 1 || text.length > 80) invalid('Column name must be 1 to 80 characters.');
  return text;
}

export function projectFolder(value) {
  if (value === null) return null;
  const text = string(value, 'Project folder').trim();
  if (!text.startsWith('/')) invalid('Project folder must be an absolute path starting with "/".');
  if (text.length > 1024) invalid('Project folder can be at most 1024 characters.');
  return text;
}

export function projectKey(value) {
  const text = string(value, 'Project key').trim();
  if (!/^[A-Z][A-Z0-9]{1,5}$/.test(text)) {
    invalid('Project key must be 2 to 6 characters, start with a letter and contain only uppercase letters and digits.');
  }
  return text;
}

export function cardTitle(value) {
  const text = singleLine(string(value, 'Card title').trim(), 'Card title');
  if (text.length < 1 || text.length > 200) invalid('Card title must be 1 to 200 characters.');
  return text;
}

export function description(value) {
  const text = string(value, 'Card description').trimEnd();
  if (text.length > 20000) invalid('Card description can be at most 20000 characters.');
  return text;
}

export function noteBody(value) {
  const text = string(value, 'Note body').trimEnd();
  if (text.length < 1 || text.length > 20000) invalid('Note body must be 1 to 20000 characters.');
  return text;
}

export function noteAuthor(value) {
  const text = singleLine(string(value, 'Note author').trim(), 'Note author');
  if (text.length < 1 || text.length > 64) invalid('Note author must be 1 to 64 characters.');
  return text;
}

export function calloutKind(value) {
  if (value !== 'note' && value !== 'decision') {
    invalid('Callout kind must be note or decision.');
  }
  return value;
}

export function calloutAgent(value) {
  const text = singleLine(string(value, 'Callout agent').trim(), 'Callout agent');
  if (text.length < 1 || text.length > 64) invalid('Callout agent must be 1 to 64 characters.');
  return text;
}

export function calloutTitle(value) {
  const text = singleLine(string(value, 'Callout title').trim(), 'Callout title');
  if (text.length < 1 || text.length > 200) invalid('Callout title must be 1 to 200 characters.');
  return text;
}

export function calloutBody(value) {
  const text = string(value, 'Callout body').trimEnd();
  if (text.length > 20000) invalid('Callout body can be at most 20000 characters.');
  return text;
}

export function calloutAnswer(value) {
  const text = string(value, 'Callout answer').trimEnd();
  if (text.length < 1 || text.length > 20000) {
    invalid('Callout answer must be 1 to 20000 characters.');
  }
  return text;
}

export function calloutOptions(value) {
  if (!Array.isArray(value)) invalid('Callout options must be a list of strings.');
  if (value.length < 2 || value.length > 6) {
    invalid('Callout options must have 2 to 6 choices.');
  }
  const seen = new Set();
  return value.map((item) => {
    const text = singleLine(string(item, 'Callout option').trim(), 'Callout option');
    if (text.length < 1 || text.length > 160) {
      invalid('Callout options must each be 1 to 160 characters.');
    }
    const key = text.toLowerCase();
    if (seen.has(key)) invalid('Callout options must be unique.');
    seen.add(key);
    return text;
  });
}

export function agentValue(value) {
  if (value === null) return null;
  const text = string(value, 'Agent').trim();
  if (text.length > 64) invalid('Agent can be at most 64 characters.');
  return text;
}

export function positionValue(value) {
  if (typeof value !== 'number' || !Number.isInteger(value)) invalid('Position must be an integer.');
  if (value < 0) invalid('Position cannot be negative.');
  return value;
}

export function revValue(value) {
  if (typeof value !== 'number' || !Number.isInteger(value)) invalid('rev must be an integer.');
  return value;
}

export function booleanValue(value, field) {
  if (typeof value !== 'boolean') invalid(`${field} must be true or false.`);
  return value;
}

export const PRIORITIES = ['urgent', 'high', 'normal', 'low'];

export function priorityValue(value) {
  if (value === null) return null;
  if (!PRIORITIES.includes(value)) {
    invalid(`Priority must be ${PRIORITIES.join(', ')} or null.`);
  }
  return value;
}

export function linkKind(value) {
  if (value !== 'needs' && value !== 'with') invalid('Link kind must be needs or with.');
  return value;
}

const SLUG_MESSAGE = 'Feature slug must be kebab-case, 1 to 60 characters, like phone-backgrounds.';

export function featureSlug(value) {
  if (typeof value !== 'string') invalid(SLUG_MESSAGE);
  const text = value.trim();
  if (text.length > 60 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(text)) invalid(SLUG_MESSAGE);
  return text;
}

export function featureTitle(value) {
  const text = singleLine(string(value, 'Feature title').trim(), 'Feature title');
  if (text.length < 1 || text.length > 200) invalid('Feature title must be 1 to 200 characters.');
  return text;
}

// A card's feature list: slugs, each counted once, in the order given.
export function featureSlugs(value) {
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) {
    invalid('Card features must be a list of feature slugs.');
  }
  return [...new Set(value.map(featureSlug))];
}

export function itemText(value) {
  const text = singleLine(string(value, 'Item text').trim(), 'Item text');
  if (text.length < 1 || text.length > 300) invalid('Item text must be 1 to 300 characters.');
  return text;
}

export function itemNote(value) {
  if (value === null) return null;
  const text = string(value, 'Item note').trimEnd();
  if (text.length > 2000) invalid('Item note can be at most 2000 characters.');
  return text.length === 0 ? null : text;
}

export function itemKind(value) {
  if (value !== 'todo' && value !== 'check' && value !== 'human_check') {
    invalid('Item kind must be todo, check or human_check.');
  }
  return value;
}

export function itemState(value) {
  if (value !== 'open' && value !== 'done' && value !== 'skipped') {
    invalid('Item state must be open, done or skipped.');
  }
  return value;
}

// A list of new checklist items. Each object has a text and an optional kind.
export function itemsList(value) {
  const message = 'Items must be a list of 1 to 50 items, each with a text.';
  if (!Array.isArray(value) || value.length < 1 || value.length > 50) invalid(message);
  return value.map((item) => {
    if (!isPlainObject(item) || typeof item.text !== 'string') invalid(message);
    checkFields(item, ['text', 'kind'], 'Item');
    return {
      text: itemText(item.text),
      kind: item.kind === undefined ? 'todo' : itemKind(item.kind),
    };
  });
}

export function positiveId(value, field) {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1) {
    invalid(`${field} must be a positive integer.`);
  }
  return value;
}

export function validateArgs(schema, args) {
  const input = args === undefined ? {} : args;
  if (!isPlainObject(input)) invalid('Tool arguments must be a JSON object.');
  const properties = schema.properties || {};
  for (const name of schema.required || []) {
    if (!(name in input) || input[name] === undefined) invalid(`Missing argument "${name}".`);
  }
  for (const name of Object.keys(input)) {
    if (!(name in properties)) {
      if (schema.additionalProperties === false) invalid(`Unknown argument "${name}".`);
      continue;
    }
    if (!matchesType(properties[name].type, input[name])) {
      invalid(`Argument "${name}" has the wrong type.`);
    }
  }
  return input;
}

function matchesType(type, value) {
  const types = Array.isArray(type) ? type : [type];
  return types.some((one) => {
    switch (one) {
      case 'string':
        return typeof value === 'string';
      case 'integer':
        return typeof value === 'number' && Number.isInteger(value);
      case 'number':
        return typeof value === 'number' && Number.isFinite(value);
      case 'boolean':
        return typeof value === 'boolean';
      case 'object':
        return isPlainObject(value);
      case 'array':
        return Array.isArray(value);
      default:
        return true;
    }
  });
}

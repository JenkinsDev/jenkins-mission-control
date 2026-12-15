export class KanbanError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'KanbanError';
    this.code = code;
  }
}

export const STATUS_BY_CODE = {
  invalid: 400,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  too_large: 413,
  internal: 500,
};

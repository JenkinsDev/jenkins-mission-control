// The kanban server client: every fetch lives here, and the views call the
// named route helpers below instead of building paths.

import { exec } from "herdr";
import { selectedMachine } from "./machine.js";
import { curlArgs, parseCurl } from "./remote.js";

export const BASE = "http://127.0.0.1:4317";

// Resolves with the parsed body (null for 204). Rejects with
// { code, message, status } for an error answer, and with
// { code: "offline", message } when the server can't be reached.
export async function request(method, path, body) {
  const machine = selectedMachine();
  let res;
  if (machine === null) {
    const options = { method };
    if (body !== undefined) {
      options.headers = { "content-type": "application/json" };
      options.body = JSON.stringify(body);
    }
    try {
      res = await fetch(BASE + path, options);
    } catch {
      throw { code: "offline", message: "The kanban server isn't running." };
    }
  } else {
    let result;
    try {
      result = await exec("curl", curlArgs(BASE, method, path, body, 40), { on: machine, timeout: 45000 });
    } catch {
      throw { code: "offline", message: `${machine} can't be reached.` };
    }
    const { status, text } = parseCurl(result, machine);
    res = { ok: status >= 200 && status < 300, status, text: async () => text };
  }
  let text = "";
  try { text = await res.text(); } catch {}
  let data = null;
  if (text) {
    try { data = JSON.parse(text); } catch { data = null; }
  }
  if (!res.ok) {
    const error = data?.error;
    throw {
      code: typeof error?.code === "string" ? error.code : "internal",
      message: typeof error?.message === "string" ? error.message : `Request failed (${res.status}).`,
      status: res.status,
    };
  }
  return res.status === 204 ? null : data;
}

const enc = encodeURIComponent;

export const getChanges = (since) => request("GET", `/changes?since=${enc(since)}`);
export const listProjects = () => request("GET", "/projects?archived=1");
export const createProject = (name) => request("POST", "/projects", { name });
export const getBoard = (id) => request("GET", `/projects/${enc(id)}?archived=1`);
export const updateProject = (id, patch) => request("PATCH", `/projects/${enc(id)}`, patch);
export const deleteProject = (id) => request("DELETE", `/projects/${enc(id)}`);
export const createColumn = (projectId, name) => request("POST", `/projects/${enc(projectId)}/columns`, { name });
export const updateColumn = (id, patch) => request("PATCH", `/columns/${enc(id)}`, patch);
export const deleteColumn = (id, moveTo) =>
  request("DELETE", `/columns/${enc(id)}${moveTo != null ? `?move_to=${enc(moveTo)}` : ""}`);
export const createCard = (columnId, title) => request("POST", `/columns/${enc(columnId)}/cards`, { title });
export const getCard = (id) => request("GET", `/cards/${enc(id)}`);
export const updateCard = (id, patch) => request("PATCH", `/cards/${enc(id)}`, patch);
export function moveCard(id, columnId, position) {
  const body = { column_id: columnId };
  if (position !== undefined && position !== null) body.position = position;
  return request("POST", `/cards/${enc(id)}/move`, body);
}
// kind is "needs" (from needs to) or "with" (finished together).
export const addLink = (kind, from, to) => request("POST", "/links", { kind, from, to });
export const deleteLink = (id) => request("DELETE", `/links/${enc(id)}`);
export const deleteCard = (id) => request("DELETE", `/cards/${enc(id)}`);
export const createFeature = (projectId, slug, title) =>
  request("POST", `/projects/${enc(projectId)}/features`, { slug, title });
export const updateFeature = (id, patch) => request("PATCH", `/features/${enc(id)}`, patch);
export const addNote = (cardId, author, body) => request("POST", `/cards/${enc(cardId)}/notes`, { author, body });
export const updateNote = (id, body) => request("PATCH", `/notes/${enc(id)}`, { body });
export const deleteNote = (id) => request("DELETE", `/notes/${enc(id)}`);
export const addItems = (cardId, items) => request("POST", `/cards/${enc(cardId)}/items`, { items });
export const updateItem = (itemId, patch) => request("PATCH", `/items/${enc(itemId)}`, patch);
export const deleteItem = (itemId) => request("DELETE", `/items/${enc(itemId)}`);

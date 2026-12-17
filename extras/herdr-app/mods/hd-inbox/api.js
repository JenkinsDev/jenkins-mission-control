// The kanban server client for the Inbox: every fetch lives here, and the
// views call the named route helpers below instead of building paths.
// BASE, request and getChanges are copied from hd-kanban/api.js (mods can't
// import each other's files): keep them the same.

export const BASE = "http://127.0.0.1:4317";

// Resolves with the parsed body (null for 204). Rejects with
// { code, message, status } for an error answer, and with
// { code: "offline", message } when the server can't be reached.
export async function request(method, path, body) {
  const options = { method };
  if (body !== undefined) {
    options.headers = { "content-type": "application/json" };
    options.body = JSON.stringify(body);
  }
  let res;
  try {
    res = await fetch(BASE + path, options);
  } catch {
    throw { code: "offline", message: "The kanban server isn't running." };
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
export const listPending = () => request("GET", "/callouts?pending=1&limit=500");
export const patchCallout = (id, patch) => request("PATCH", `/callouts/${enc(id)}`, patch);

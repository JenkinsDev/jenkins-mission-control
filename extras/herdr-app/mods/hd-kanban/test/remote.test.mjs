import test from "node:test";
import assert from "node:assert/strict";
import { curlArgs, parseCurl } from "../remote.js";

const BASE = "http://127.0.0.1:4317";

test("curlArgs builds a GET without a body", () => {
  assert.deepEqual(
    curlArgs(BASE, "GET", "/projects?archived=1", undefined, 40),
    [
      "-sS", "-X", "GET", "--max-time", "40", "-w", "\\n%{http_code}",
      "http://127.0.0.1:4317/projects?archived=1",
    ],
  );
});

test("curlArgs sends a JSON body with its content type", () => {
  assert.deepEqual(
    curlArgs(BASE, "PATCH", "/cards/MC-1", { title: "Fix it" }, 40),
    [
      "-sS", "-X", "PATCH", "--max-time", "40", "-w", "\\n%{http_code}",
      "-H", "content-type: application/json", "--data-binary", '{"title":"Fix it"}',
      "http://127.0.0.1:4317/cards/MC-1",
    ],
  );
});

test("parseCurl splits a 200 response into its status and body", () => {
  const result = parseCurl({ code: 0, stdout: '{"ok":true}\n200', stderr: "" }, "david-desktop");
  assert.deepEqual(result, { status: 200, text: '{"ok":true}' });
});

test("parseCurl returns an empty body for a 204", () => {
  const result = parseCurl({ code: 0, stdout: "\n204", stderr: "" }, "david-desktop");
  assert.deepEqual(result, { status: 204, text: "" });
});

test("parseCurl keeps an error body and status for a 404", () => {
  const body = '{"error":{"code":"not_found","message":"No such card."}}';
  const result = parseCurl({ code: 0, stdout: `${body}\n404`, stderr: "" }, "david-desktop");
  assert.deepEqual(result, { status: 404, text: body });
});

test("parseCurl throws offline when curl exits non-zero", () => {
  assert.throws(
    () => parseCurl({ code: 7, stdout: "", stderr: "Could not connect" }, "david-desktop"),
    (e) => e.code === "offline" && e.message === "The kanban server isn't running on david-desktop.",
  );
});

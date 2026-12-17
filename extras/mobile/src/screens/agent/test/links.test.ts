import test from "node:test";
import assert from "node:assert/strict";
import { classifyLink } from "../links.ts";
import { splitTerminalKey, terminalKey } from "../../../core/protocol.ts";

test("classifyLink recognises local web pages", () => {
  assert.deepEqual(classifyLink("http://localhost:3000/app?x=1#top"), {
    kind: "web-local",
    port: 3000,
    path: "/app?x=1#top",
  });
  assert.deepEqual(classifyLink("http://localhost"), {
    kind: "web-local",
    port: 80,
    path: "/",
  });
  assert.deepEqual(classifyLink("https://127.0.0.1/dash"), {
    kind: "web-local",
    port: 443,
    path: "/dash",
  });
  assert.deepEqual(classifyLink("http://[::1]:5173/vite?q=1"), {
    kind: "web-local",
    port: 5173,
    path: "/vite?q=1",
  });
  assert.deepEqual(classifyLink("http://0.0.0.0:8080/"), {
    kind: "web-local",
    port: 8080,
    path: "/",
  });
  assert.deepEqual(classifyLink("https://localhost:8443?tab=one"), {
    kind: "web-local",
    port: 8443,
    path: "/?tab=one",
  });
});

test("classifyLink recognises other web and mail links", () => {
  assert.deepEqual(classifyLink("https://example.com/docs?q=1#intro"), {
    kind: "web",
    url: "https://example.com/docs?q=1#intro",
  });
  assert.deepEqual(classifyLink("mailto:dev@example.com"), {
    kind: "mail",
    url: "mailto:dev@example.com",
  });
  assert.deepEqual(classifyLink("http://localhost.evil.com:3000/x"), {
    kind: "web",
    url: "http://localhost.evil.com:3000/x",
  });
});

test("classifyLink strips line suffixes from files", () => {
  assert.deepEqual(classifyLink("/Users/me/app/src/index.ts:12"), {
    kind: "file",
    path: "/Users/me/app/src/index.ts",
    line: 12,
  });
  assert.deepEqual(classifyLink("/Users/me/app/src/index.ts:12:3"), {
    kind: "file",
    path: "/Users/me/app/src/index.ts",
    line: 12,
  });
  assert.deepEqual(classifyLink("~/project/README.md#L42"), {
    kind: "file",
    path: "~/project/README.md",
    line: 42,
  });
  assert.deepEqual(classifyLink("src/app.ts"), {
    kind: "file",
    path: "src/app.ts",
    line: null,
  });
  assert.deepEqual(classifyLink("README.md:7"), {
    kind: "file",
    path: "README.md",
    line: 7,
  });
  assert.deepEqual(classifyLink("file:///Users/me/My%20File.ts:9"), {
    kind: "file",
    path: "/Users/me/My File.ts",
    line: 9,
  });
  assert.deepEqual(classifyLink("file:///tmp/notes.md#L3"), {
    kind: "file",
    path: "/tmp/notes.md",
    line: 3,
  });
  assert.deepEqual(classifyLink("./scripts/run"), {
    kind: "file",
    path: "./scripts/run",
    line: null,
  });
});

test("classifyLink rejects unsafe and non-file values", () => {
  assert.deepEqual(classifyLink("javascript:alert(1)"), { kind: "none" });
  assert.deepEqual(classifyLink("data:text/html,hi"), { kind: "none" });
  assert.deepEqual(classifyLink("vbscript:msgbox(1)"), { kind: "none" });
  assert.deepEqual(classifyLink("hello"), { kind: "none" });
  assert.deepEqual(classifyLink("two words/file.ts"), { kind: "none" });
  assert.deepEqual(classifyLink("http://"), { kind: "none" });
  assert.deepEqual(classifyLink(""), { kind: "none" });
});

test("terminal keys split back into environment and terminal", () => {
  assert.deepEqual(splitTerminalKey(terminalKey("mac", "t7")), {
    environment: "mac",
    terminal: "t7",
  });
  assert.deepEqual(splitTerminalKey(terminalKey("env_1", "t:2")), {
    environment: "env_1",
    terminal: "t:2",
  });
  assert.equal(splitTerminalKey("nocolon"), null);
  assert.equal(splitTerminalKey(":t7"), null);
  assert.equal(splitTerminalKey("mac:"), null);
});

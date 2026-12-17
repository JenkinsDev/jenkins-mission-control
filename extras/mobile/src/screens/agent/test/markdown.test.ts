import test from "node:test";
import assert from "node:assert/strict";
import { parseInline, parseMarkdown, parseTable } from "../markdown.ts";

test("markdown parses paragraphs, headings, lists, code blocks and tables", () => {
  const blocks = parseMarkdown(`# Title

First line
second line

- one
- two
  1. nested

\`\`\`js
const x = 1;
\`\`\`

| a | b |
| --- | --- |
| 1 | 2 |

## End`);
  assert.deepEqual(
    blocks.map((block) => block.type),
    ["heading", "paragraph", "list", "code", "table", "heading"],
  );
  const paragraph = blocks[1];
  assert.equal(paragraph.type === "paragraph" && paragraph.parts[0].type === "text" && paragraph.parts[0].text, "First line\nsecond line");
  const list = blocks[2];
  assert.ok(list.type === "list");
  assert.equal(list.items.length, 3);
  assert.equal(list.items[0].depth, 0);
  assert.equal(list.items[1].depth, 0);
  assert.equal(list.items[2].depth, 1);
  assert.equal(list.items[2].ordered, true);
  const code = blocks[3];
  assert.ok(code.type === "code");
  assert.equal(code.language, "js");
  assert.equal(code.text, "const x = 1;");
  const table = blocks[4];
  assert.ok(table.type === "table");
  assert.match(table.text, /\| a \| b \|/);
});

test("tables parse into trimmed rows and cells without the separator", () => {
  const rows = parseTable(
    "| Request | Before | After |\n| --- | --- | --- |\n| Mount load | 1 | 1 |\n| Reconnect | full board | changes only |",
  );
  assert.deepEqual(rows, [
    ["Request", "Before", "After"],
    ["Mount load", "1", "1"],
    ["Reconnect", "full board", "changes only"],
  ]);
});

test("tables accept missing outer pipes and keep empty inner cells", () => {
  const rows = parseTable("name | value\n--- | ---\n| a |  |\n| b | **two** |");
  assert.deepEqual(rows, [
    ["name", "value"],
    ["a", ""],
    ["b", "**two**"],
  ]);
});

test("indented wrapped lines continue a list item", () => {
  const blocks = parseMarkdown("- item one\n  wraps **here**\n- item two");
  assert.equal(blocks.length, 1);
  const list = blocks[0];
  assert.ok(list.type === "list");
  assert.equal(list.items.length, 2);
  const first = list.items[0].parts;
  assert.equal(first[0].type, "text");
  assert.equal(first[0].type === "text" && first[0].text, "item one\nwraps ");
  assert.ok(first.some((part) => part.type === "strong"));
  const strong = first.find((part) => part.type === "strong");
  assert.ok(strong && strong.type === "strong");
  assert.deepEqual(strong.parts, [{ type: "text", text: "here" }]);
  assert.deepEqual(list.items[1].parts, [{ type: "text", text: "item two" }]);
});

test("an unindented line after a list starts a paragraph", () => {
  const blocks = parseMarkdown("- item one\n  wraps here\nplain text");
  assert.deepEqual(
    blocks.map((block) => block.type),
    ["list", "paragraph"],
  );
  const list = blocks[0];
  assert.ok(list.type === "list");
  assert.equal(list.items.length, 1);
  const paragraph = blocks[1];
  assert.ok(paragraph.type === "paragraph");
  assert.deepEqual(paragraph.parts, [{ type: "text", text: "plain text" }]);
});

test("nested list items keep their depth", () => {
  const blocks = parseMarkdown("- one\n  - nested\n    - deeper");
  assert.equal(blocks.length, 1);
  const list = blocks[0];
  assert.ok(list.type === "list");
  assert.deepEqual(
    list.items.map((item) => item.depth),
    [0, 1, 2],
  );
});

test("inline markdown handles bold, italic, code and links", () => {
  const parts = parseInline("A **bold** and *soft* and `code` with [docs](https://example.com).");
  const strong = parts.find((part) => part.type === "strong");
  assert.ok(strong && strong.type === "strong");
  assert.deepEqual(strong.parts, [{ type: "text", text: "bold" }]);
  const em = parts.find((part) => part.type === "em");
  assert.ok(em && em.type === "em");
  assert.deepEqual(em.parts, [{ type: "text", text: "soft" }]);
  const code = parts.find((part) => part.type === "code");
  assert.ok(code && code.type === "code");
  assert.equal(code.text, "code");
  const link = parts.find((part) => part.type === "link");
  assert.ok(link && link.type === "link");
  assert.equal(link.url, "https://example.com");
});

test("snake_case stays plain and unsafe links are not links", () => {
  const parts = parseInline("use snake_case_name and [bad](javascript:alert(1))");
  const text = parts.map((part) => (part.type === "text" ? part.text : "")).join("");
  assert.match(text, /snake_case_name/);
  assert.equal(parts.some((part) => part.type === "link"), false);
  const underscore = parseInline("an _emphasised_ word");
  assert.ok(underscore.some((part) => part.type === "em"));
});

test("markdown links keep files, local pages and line suffixes", () => {
  const cases: Array<[string, string]> = [
    ["[app](/Users/me/app.ts:12)", "/Users/me/app.ts:12"],
    ["[app](src/app.ts:12:3)", "src/app.ts:12:3"],
    ["[cfg](~/project/cfg.json#L4)", "~/project/cfg.json#L4"],
    ["[doc](file:///tmp/notes.md)", "file:///tmp/notes.md"],
    ["[local](http://localhost:3000/app)", "http://localhost:3000/app"],
  ];
  for (const [source, url] of cases) {
    const parts = parseInline(source);
    const link = parts.find((part) => part.type === "link");
    assert.ok(link && link.type === "link", source);
    assert.equal(link.url, url);
  }
  assert.equal(parseInline("[plain](plain)").some((part) => part.type === "link"), false);
  assert.equal(
    parseInline("[space](two words/file.ts)").some((part) => part.type === "link"),
    false,
  );
  assert.equal(
    parseInline("[bad](data:text/html,hi)").some((part) => part.type === "link"),
    false,
  );
});

test("bare URLs and angle autolinks become links", () => {
  const bare = parseInline("See https://example.com/path?q=1. Then.");
  const bareLink = bare.find((part) => part.type === "link");
  assert.ok(bareLink && bareLink.type === "link");
  assert.equal(bareLink.url, "https://example.com/path?q=1");
  assert.equal(bareLink.text, "https://example.com/path?q=1");
  const tail = bare.slice(bare.indexOf(bareLink) + 1);
  assert.equal(tail.map((part) => (part.type === "text" ? part.text : "")).join(""), ". Then.");

  const angle = parseInline("Open <http://localhost:3000/app> now");
  const angleLink = angle.find((part) => part.type === "link");
  assert.ok(angleLink && angleLink.type === "link");
  assert.equal(angleLink.url, "http://localhost:3000/app");
  assert.equal(angleLink.text, "http://localhost:3000/app");

  const wrapped = parseInline("(https://example.com/a_(b))");
  const wrappedLink = wrapped.find((part) => part.type === "link");
  assert.ok(wrappedLink && wrappedLink.type === "link");
  assert.equal(wrappedLink.url, "https://example.com/a_(b)");

  const code = parseInline("run `https://example.com` now");
  assert.equal(code.some((part) => part.type === "link"), false);
  assert.ok(code.some((part) => part.type === "code"));
});

test("parseMarkdownCached gives the same blocks as parseMarkdown, and reuses them", async () => {
  const { parseMarkdown, parseMarkdownCached } = await import("../markdown.ts");
  const text = "**Done.**\n\n- one\n- two";
  const first = parseMarkdownCached(text);
  assert.deepEqual(first, parseMarkdown(text));
  assert.equal(parseMarkdownCached(text), first);
});

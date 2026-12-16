import test from "node:test";
import assert from "node:assert/strict";
import { parseInline, parseMarkdown } from "../markdown.ts";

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

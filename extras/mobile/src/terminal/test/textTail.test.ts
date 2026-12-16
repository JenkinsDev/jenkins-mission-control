import test from "node:test";
import assert from "node:assert/strict";
import {
  createTerminalTail,
  detectOptionCount,
  stripTerminal,
} from "../textTail.ts";
import { encodeControlKey, promptKeyRows } from "../keyInput.ts";

test("terminal text strips ansi sequences and applies carriage returns", () => {
  const clean = stripTerminal(
    "\u001b[?25l\u001b[32mhello\u001b[0m\r\n\roverwrite\u001b[K\nnext",
  );
  assert.equal(clean, "hello\noverwrite\nnext");
});

test("tail decodes split utf8 and reports options", () => {
  const tail = createTerminalTail();
  const bytes = new TextEncoder().encode(
    "done\n\nRun this command?\n\n  npm test\n\n❯ 1. Yes\n  2. No\n  3. Later\n  4. Never\n  5. Ask\n  6. Stop\n",
  );
  tail.write(bytes.slice(0, 37));
  tail.write(bytes.slice(37));
  const info = tail.summary();
  assert.equal(info.options, 6);
  tail.write(new TextEncoder().encode("still here"));
  assert.match(tail.text(), /still here/);
  tail.reset();
  assert.equal(tail.text(), "");
});

test("at least five options always show, and more when more are listed", () => {
  assert.equal(detectOptionCount(["nothing numbered"]), 5);
  assert.equal(detectOptionCount(["❯ 1. A", "2. B", "3. C", "4. D", "5. E", "6. F", "7. G"]), 7);
});

test("control key bar encodes bytes with CR enter and ctrl arrows", () => {
  assert.equal(encodeControlKey("esc", false), "\u001b");
  assert.equal(encodeControlKey("tab", false), "\t");
  assert.equal(encodeControlKey("up", false), "\u001b[A");
  assert.equal(encodeControlKey("up", true), "\u001b[1;5A");
  assert.equal(encodeControlKey("down", true), "\u001b[1;5B");
  assert.equal(encodeControlKey("enter", true), "\r");
});

test("prompt key rows include esc, numbers, arrows and space", () => {
  const rows = promptKeyRows(3);
  assert.deepEqual(
    rows.map((row) => row.map((key) => key.name)),
    [["esc", "1", "2", "3", "up", "down"], ["left", "right", "space"]],
  );
  const nine = promptKeyRows(9);
  assert.deepEqual(
    nine.map((row) => row.map((key) => key.name)),
    [
      ["esc", "1", "2", "3", "4", "5", "6", "up", "down"],
      ["7", "8", "9"],
      ["left", "right", "space"],
    ],
  );
});

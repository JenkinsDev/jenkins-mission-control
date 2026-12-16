import { test } from "node:test";
import assert from "node:assert/strict";
import { createMenus, parseMenu } from "../src/hc/menu.mjs";

// Laid out as each program draws them; the wording is made up.
const RULE = "─".repeat(60);
const claude = (rows, hint) => ["⏺ 1. An earlier list", "  2. in a reply", RULE, ...rows, "", `  ${hint}`].join("\n");
const CLAUDE_FIRST = claude(
  ["  Ask  Colour   Extras   Submit", "", "  Which colour?", "  ❯ 1. Blue", "       Like the sea", "    2. Green", "       Green", "    3. Type something else"],
  "↑/↓ to navigate · ←/→ to switch · enter to select · esc to cancel",
);
const claudeMulti = (a, b) =>
  claude(
    ["  Ask · Extras", "", "  Which extras?", `  ❯ 1. [${a}] Search`, `    2. [${b}] Sort`, "    3. [ ] Type something else", "       Submit"],
    "↑/↓ to navigate · space to toggle · esc to cancel",
  );
const CLAUDE_REVIEW = claude(
  ["  Ask  Colour ✔   Extras ✔   Submit", "", "  Colour:  Green", "  Extras:  Sort", "", "  ❯ 1. Submit answers", "    2. Cancel"],
  "↑/↓ to navigate · ←/→ to switch · enter to select · esc to cancel",
);
const CLAUDE_PERMISSION = claude(
  [" Bash command", " List the files", "", "╌".repeat(60), " ls docs", "╌".repeat(60), "", " Do you want to proceed?", " ❯ 1. Yes", "   2. No"],
  "tab to amend · esc to cancel",
);
const CODEX_PERMISSION = [
  "  Would you like to run the following command?", "", "  Reason: It writes a file", "", "  $ make build", "", "",
  "› 1. Yes, proceed (y)", "  2. Yes, and don't ask again for commands that start", "     with `make` (p)", "  3. No (esc)", "",
  "  Press enter to confirm or esc to cancel",
].join("\n");
const OPENCODE = ["  ┃", "  ┃  Questions", "  ┃", "  ┃  Which size?", "  ┃", "  ┃  1. Small", "  ┃     Small", "  ┃  2. Large", "  ┃     Large", "  ┃  3. Type your own answer", "  ┃", "  ┃  ↑↓ select  enter submit  esc dismiss", "  ┃        "].join("\n");
const OPENCODE_REVIEW = ["  ┃  Questions", "  ┃", "  ┃  Extras  Submit", "  ┃", "  ┃  Extras: Search, Sort", "  ┃", "  ┃  ⇆ tab  enter submit  esc dismiss"].join("\n");
const ANTIGRAVITY = ["Question", RULE, "", "Question 1/1: Which size?", "", "> 1. Small", "  2. Large", "  3. Write-in...", "", "  ↑/↓ Navigate · enter Select · esc Skip", "esc to cancel     "].join("\n");

test("parseMenu reads the menus of every agent", () => {
  const first = parseMenu(CLAUDE_FIRST);
  assert.deepEqual([first.kind, first.text, first.more, first.typed], ["question", "Which colour?", true, "3"]);
  assert.deepEqual(first.options.map(({ key, label, description }) => [key, label, description]), [["1", "Blue", "Like the sea"], ["2", "Green", ""]]);

  const multi = parseMenu(claudeMulti(" ", "✔"));
  assert.deepEqual([multi.multi, multi.next, multi.typed], [true, ["right", "enter"], null]);
  assert.deepEqual(multi.options.map((option) => option.checked), [false, true]);
  assert.notEqual(multi.id, parseMenu(claudeMulti(" ", " ")).id);

  const review = parseMenu(CLAUDE_REVIEW);
  assert.deepEqual([review.kind, review.text, review.options[0].key], ["review", "Colour:  Green\nExtras:  Sort", "1"]);
  assert.equal(review.options.length, 1);

  const permission = parseMenu(CLAUDE_PERMISSION);
  assert.deepEqual([permission.kind, permission.text, permission.detail], ["approval", "Do you want to proceed?", "Bash command\nList the files\nls docs"]);

  const codex = parseMenu(CODEX_PERMISSION);
  assert.equal(codex.detail, "Reason: It writes a file\n$ make build");
  assert.deepEqual(codex.options.map((option) => option.label), ["Yes, proceed", "Yes, and don't ask again for commands that start with `make`", "No"]);

  assert.deepEqual(parseMenu(OPENCODE).options.map((option) => option.label), ["Small", "Large"]);
  assert.deepEqual([parseMenu(OPENCODE_REVIEW).text, parseMenu(OPENCODE_REVIEW).options[0].key], ["Extras: Search, Sort", "enter"]);
  assert.deepEqual([parseMenu(ANTIGRAVITY).text, parseMenu(ANTIGRAVITY).typed], ["Which size?", "3"]);
});

test("parseMenu gives nothing when it isn't sure", () => {
  assert.equal(parseMenu(""), null);
  assert.equal(parseMenu("1. One\n2. Two\n\n❯\n" + RULE + "\n  esc to interrupt"), null);
  assert.equal(parseMenu(["  2. Two", "", "  enter to select · esc to cancel"].join("\n")), null);
  // Numbers typed while the text field is open would end up in the text.
  assert.equal(parseMenu(CLAUDE_FIRST.replace("❯ 1.", "  1.").replace("  3. Type", "❯ 3. Type")), null);
});

function fake(screens) {
  const pressed = [];
  let at = 0;
  return {
    pressed,
    client: {
      async request(method, params) {
        if (method === "terminal.get") return { status: { state: at < screens.length ? "blocked" : "working" } };
        if (method === "terminal.read") return { text: screens[at] ?? "" };
        pressed.push(method === "terminal.send" ? { text: params.text, force: params.force } : params.keys);
        at += 1;
        return {};
      },
    },
    wait: async () => {},
  };
}

test("choose presses only what the person saw", async () => {
  const one = fake([CLAUDE_FIRST, CLAUDE_REVIEW]);
  const menus = createMenus(one);
  const { menu } = await menus.menu({ terminal: "t1" });
  const stale = await menus.choose({ terminal: "t1", menu: "old", picks: ["1"] });
  assert.deepEqual([stale.chosen, stale.menu.id], [false, menu.id]);
  assert.equal((await menus.choose({ terminal: "t1", menu: menu.id, picks: ["9"] })).chosen, false);
  assert.deepEqual(one.pressed, []);
  const done = await menus.choose({ terminal: "t1", menu: menu.id, picks: ["2"] });
  assert.deepEqual([done.chosen, done.menu.kind], [true, "review"]);
  // The same tap again finds another menu and presses nothing.
  assert.equal((await menus.choose({ terminal: "t1", menu: menu.id, picks: ["2"] })).chosen, false);
  assert.deepEqual(one.pressed, [["2"]]);
});

test("choose ticks only what differs, and checks the ticks before moving on", async () => {
  const start = parseMenu(claudeMulti(" ", "✔"));
  const good = fake([claudeMulti(" ", "✔"), claudeMulti("✔", " ")]);
  const sent = await createMenus(good).choose({ terminal: "t1", menu: start.id, picks: ["1"] });
  assert.deepEqual([sent.chosen, sent.menu], [true, null]);
  assert.deepEqual(good.pressed, [["1", "2"], ["right", "enter"]]);

  const bad = fake([claudeMulti(" ", "✔"), claudeMulti("✔", "✔")]);
  assert.equal((await createMenus(bad).choose({ terminal: "t1", menu: start.id, picks: ["1"] })).chosen, false);
  assert.deepEqual(bad.pressed, [["1", "2"]]);
});

test("choose types an answer of the person's own", async () => {
  const own = fake([OPENCODE, OPENCODE.replace("enter submit  esc dismiss", "enter confirm  esc close")]);
  const { id } = parseMenu(OPENCODE);
  assert.equal((await createMenus(own).choose({ terminal: "t1", menu: id, text: " Medium " })).chosen, true);
  assert.deepEqual(own.pressed, [["3"], { text: "Medium", force: true }]);
});

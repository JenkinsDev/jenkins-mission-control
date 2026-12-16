// Reads the menu an agent is waiting on from its terminal screen. Claude doesn't
// write a question to its transcript until it is answered, and Antigravity has no
// transcript, so the screen is the one place every agent's menu can be found.
import { createHash } from "node:crypto";

const OPTION = /^\s*(?:[❯›>]\s*)?([1-9])\.\s+(?:\[([^\]])\]\s*)?(\S.*)$/;
const TYPED = /^(type something|type your own|write-in)/i;
const ASKS = /^(would you like|do you want|do you trust|allow)\b/i;
const BORDER = /^\s*─{10,}/;
const STEPS = /^\s*(?:Ask\s+)?\S.*\sSubmit$/;

const oneLine = (lines) => lines.map((line) => line.trim()).filter(Boolean).join(" ");

/** The menu at the bottom of a screen, or null when there is none it is sure of. */
export function parseMenu(screen) {
  const lines = String(screen ?? "").split("\n").map((line) => line.replace(/^\s*┃ ?/, "").trimEnd());
  while (lines.length > 0 && !lines.at(-1)) lines.pop();

  // The hint line closes every menu: "↑/↓ to navigate · enter to select · esc to cancel".
  let foot = lines.length - 1;
  while (foot >= 0 && foot > lines.length - 5 && !/\benter\b|\bspace\b|\btab\b/i.test(lines[foot])) foot -= 1;
  const hint = lines[foot] ?? "";
  if (!/\besc\b/i.test(hint) || !/\benter\b|\bspace\b|\btab\b/i.test(hint)) return null;

  let end = foot - 1;
  while (end >= 0 && !lines[end]) end -= 1;

  // Options are numbered from 1 without gaps, so they are read from the last one up.
  const found = [];
  let top = end + 1;
  for (let at = end; at >= 0 && found.at(-1)?.number !== 1; at -= 1) {
    if (BORDER.test(lines[at])) break;
    const match = OPTION.exec(lines[at]);
    if (!match) continue;
    const number = Number(match[1]);
    if (found.length > 0 && number !== found.at(-1).number - 1) continue;
    const below = lines.slice(at + 1, top).filter((line) => line.trim());
    found.push({ number, mark: match[2], label: match[3].trim(), below, focused: /^\s*[❯›>]/.test(lines[at]) });
    top = at;
  }
  if (found.length === 0) return review(lines, end, hint);
  if (found.at(-1).number !== 1) return null;
  found.reverse();
  // Options drawn beside a preview box can't be told apart from it.
  if (found.some(({ label }) => /[│┌┐└┘]/.test(label))) return null;

  let start = top - 1;
  while (start >= 0 && !lines[start]) start -= 1;
  const above = lines.slice(Math.max(0, start - 40), start + 1);
  const border = above.findLastIndex((line) => BORDER.test(line));
  const block = above.slice(border + 1);

  const last = found.at(-1);
  const submitRow = last.below.some((line) => /^\s*(?:❯\s*)?Submit$/.test(line));
  const multi = found.some(({ mark }) => mark !== undefined);
  const steps = block.some((line) => STEPS.test(line));
  const asked = steps || block.some((line) => /^\s*(Ask ·|Questions$|Question \d+\/\d+:)/.test(line));

  if (!asked) return approval(block, found);

  if (/^Submit answers$/i.test(found[0].label)) {
    const header = block.findLastIndex((line) => STEPS.test(line));
    return finish({
      kind: "review",
      text: block.slice(header + 1).map((line) => line.trim()).filter(Boolean).join("\n"),
      options: [{ key: "1", label: "Submit answers", description: "", checked: false }],
    });
  }

  const typed = found.find(({ label, focused }) => TYPED.test(label) || (focused && label === last.label && /ctrl\+g/.test(hint)));
  // A number typed while the text field is open would land in the text.
  if (/esc close|ctrl\+g/i.test(hint) || typed?.focused) return null;

  const first = block.findLastIndex((line) => !line.trim() || STEPS.test(line));
  const text = oneLine(block.slice(first + 1)).replace(/^Question \d+\/\d+:\s*/, "");
  if (!text) return null;
  let next = null;
  if (multi) {
    if (/enter submit/i.test(hint)) next = ["enter"];
    else if (/⇆ tab/.test(hint)) next = ["tab"];
    else if (submitRow) next = ["right", "enter"];
    else if (steps) next = ["right"];
    else return null;
  }
  return finish({
    kind: "question",
    text,
    multi,
    more: steps,
    next,
    typed: typed && !multi ? String(typed.number) : null,
    options: found.filter((option) => option !== typed).map((option) => {
      const description = oneLine(option.below.filter((line) => !/^\s*(?:❯\s*)?(Next|Submit)$/.test(line)));
      return {
        key: String(option.number),
        label: option.label,
        description: description === option.label ? "" : description,
        checked: Boolean(option.mark?.trim()),
      };
    }),
  });
}

/** OpenCode's last page has no options, only "enter submit". */
function review(lines, end, hint) {
  if (!/enter submit/i.test(hint)) return null;
  const header = lines.findLastIndex((line, at) => at <= end && STEPS.test(line));
  if (header < 0 || end - header > 30) return null;
  return finish({
    kind: "review",
    text: lines.slice(header + 1, end + 1).map((line) => line.trim()).filter(Boolean).join("\n"),
    options: [{ key: "enter", label: "Submit answers", description: "", checked: false }],
  });
}

/** A permission prompt: Claude asks below the command, Codex above it. */
function approval(block, found) {
  const at = block.findLastIndex((line) => ASKS.test(line.trim()));
  if (at < 0) return null;
  const below = block.slice(at + 1).filter((line) => line.trim());
  const detail = (below.length > 0 ? below : block.slice(0, at))
    .filter((line) => line.trim() && !/^\s*╌+$/.test(line))
    .map((line) => line.trim());
  return finish({
    kind: "approval",
    text: block[at].trim(),
    detail: detail.join("\n"),
    options: found.map((option) => ({
      key: String(option.number),
      label: oneLine([option.label, ...option.below]).replace(/ \((?:[a-z]|esc)\)$/, ""),
      description: "",
      checked: false,
    })),
  });
}

function finish(menu) {
  const whole = { detail: "", multi: false, more: false, next: null, typed: null, ...menu };
  const id = createHash("sha256").update(JSON.stringify(whole)).digest("hex").slice(0, 16);
  return { id, ...whole };
}

/**
 * Reads and answers menus. `choose` reads the screen again first and presses
 * nothing unless it still shows the menu the person was looking at.
 */
export function createMenus({ client, wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)) } = {}) {
  const busy = new Map();

  const screenOf = async (terminal) =>
    (await client.request("terminal.read", { terminal, screen: true }))?.text ?? "";

  async function read(terminal) {
    const info = await client.request("terminal.get", { terminal });
    if (info?.status?.state !== "blocked") return null;
    return parseMenu(await screenOf(terminal));
  }

  async function changed(terminal, id) {
    for (let tries = 0; tries < 15; tries += 1) {
      await wait(150);
      const menu = await read(terminal);
      if (menu?.id !== id) return menu;
    }
    return read(terminal);
  }

  async function answer({ terminal, menu: id, picks = [], text } = {}) {
    const press = (keys) => client.request("terminal.keys", { terminal, keys });
    const menu = await read(terminal);
    if (!menu || menu.id !== id) return { chosen: false, menu };
    const known = new Set(menu.options.map((option) => option.key));
    if (!Array.isArray(picks) || !picks.every((key) => known.has(key))) return { chosen: false, menu };

    if (typeof text === "string" && text.trim()) {
      if (!menu.typed) return { chosen: false, menu };
      const before = await screenOf(terminal);
      await press([menu.typed]);
      for (let tries = 0; tries < 15 && (await screenOf(terminal)) === before; tries += 1) await wait(100);
      await client.request("terminal.send", { terminal, text: text.trim(), force: true });
    } else if (menu.multi) {
      const wrong = menu.options.filter((option) => option.checked !== picks.includes(option.key));
      let now = menu;
      if (wrong.length > 0) {
        await press(wrong.map((option) => option.key));
        now = await changed(terminal, id);
        for (let tries = 0; tries < 10 && !matches(now, picks); tries += 1) {
          await wait(100);
          now = await read(terminal);
        }
      }
      if (!matches(now, picks)) return { chosen: false, menu: now };
      await press(menu.next);
      return { chosen: true, menu: await changed(terminal, now.id) };
    } else {
      if (picks.length !== 1) return { chosen: false, menu };
      await press(picks);
    }
    return { chosen: true, menu: await changed(terminal, id) };
  }

  return {
    async menu({ terminal } = {}) {
      return { menu: await read(terminal) };
    },
    // One answer at a time for each terminal.
    choose(params = {}) {
      const { terminal } = params;
      const run = (busy.get(terminal) ?? Promise.resolve()).catch(() => {}).then(() => answer(params));
      busy.set(terminal, run);
      const clear = () => {
        if (busy.get(terminal) === run) busy.delete(terminal);
      };
      run.then(clear, clear);
      return run;
    },
  };
}

function matches(menu, picks) {
  return Boolean(menu?.multi) && menu.options.every((option) => option.checked === picks.includes(option.key));
}

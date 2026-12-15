// Opens the hd-pop menu at the pointer and runs the picked item's action.
// Mods can't import each other's files: copy this file to use the menu from
// another mod, and call deliverPick() at the top of that mod's render.
//
//   openMenu(cx, { title?, note?, width?, items: [{ label, run(cx), danger?, separated? }] })
//
// A title turns the menu into a confirm: the title and note sit above the items.

import { openOverlay, shared, setShared } from "herdr";

const KEY = "hd-pop.pick";
let waiting = null; // { token, resolve } for the one menu this copy has open

// The popup's height: Herdr wants one, and the menu knows its own rows.
function heightOf({ title, note, items, width }) {
  const separators = items.filter((item, i) => item.separated && i > 0).length;
  let height = 10 + items.length * 31 + separators * 9;
  if (title) {
    const perLine = Math.max(1, Math.floor((width - 26) / 6.4));
    const noteLines = note ? Math.ceil(note.length / perLine) : 0;
    height += 11 + 19 + (noteLines ? 3 + noteLines * 17 : 0) + 9;
  }
  return height;
}

export function openMenu(cx, { title = "", note = "", width = 220, items }) {
  if (!items.length) return;
  waiting?.resolve(null);
  const token = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const picked = new Promise((resolve) => { waiting = { token, resolve }; });
  cx.spawn(async (cx) => {
    const index = await picked;
    if (index === null) return;
    setShared(KEY, null);
    items[index]?.run(cx);
    cx.notify();
  });
  openOverlay({
    mod: "hd-pop", kind: "popup", width, height: heightOf({ title, note, items, width }),
    props: {
      token, title, note,
      items: items.map(({ label, danger, separated }) => ({ label, danger: Boolean(danger), separated: Boolean(separated) })),
    },
  });
}

// Herdr re-renders every mod when a shared value changes. Call this at the top
// of render: it hands a pick from this copy's menu to the task that waits for it.
export function deliverPick() {
  const pick = shared(KEY);
  if (!waiting || !pick || pick.token !== waiting.token) return;
  const { resolve } = waiting;
  waiting = null;
  resolve(pick.index);
}

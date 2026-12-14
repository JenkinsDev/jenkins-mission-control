// Opens our peek overlay for a terminal: the hd-peek bar above a live terminal block.
// A copy of hd-peek/open.js (mods cannot import each other): keep them the same.

import { openOverlay } from "herdr";

export function openPeek(address) {
  return openOverlay({
    kind: "dialog",
    width: 0.8,
    height: 0.8,
    layout: {
      type: "column",
      children: [
        {
          type: "block",
          size: { px: 40 },
          content: { mod: "hd-peek", props: { terminal: address, bar: true } },
        },
        {
          type: "block",
          content: { terminal: address },
        },
      ],
    },
  });
}

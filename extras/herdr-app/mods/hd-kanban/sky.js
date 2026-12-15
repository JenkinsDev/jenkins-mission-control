// The board's backdrop: a night sky picture that covers the view, with three
// aurora layers over it. Herdr mods have no shaders, so the motion is Herdr's
// native loops: each layer fades and drifts at its own pace, and the three
// never line up the same way twice in a row.
// scripts/make-aurora.py draws the layers.

import { div, image } from "gpui-kit";

const PICTURE = { width: 2576, height: 1507 };
const DRIFT = 0.08; // how far a layer slides, as a share of the picture's width

// fade: opacity from and to. Periods are milliseconds for there and back.
const LAYERS = [
  { file: "aurora-1.png", fade: [0.3, 1], fadeMs: 11000, driftMs: 47000 },
  { file: "aurora-2.png", fade: [0.15, 0.9], fadeMs: 17000, driftMs: 61000 },
  { file: "aurora-3.png", fade: [0.2, 1], fadeMs: 7000, driftMs: 37000 },
];

// `size` is the view's size from on_size_change; nothing is drawn before it is known.
// `look` says which part of the picture a short view shows: 0 its top, 1 its bottom.
export function sky(size, look = 0.5) {
  if (!size?.width || !size?.height) return [];
  // Cover: fill the view, keep the picture's shape, crop the overflow evenly.
  const scale = Math.max(size.width / PICTURE.width, size.height / PICTURE.height);
  const width = PICTURE.width * scale;
  const height = PICTURE.height * scale;
  const left = (size.width - width) / 2;
  const top = (size.height - height) * look;
  const slide = width * DRIFT;
  return [
    image("mods/hd-kanban/sky/night.jpg").absolute().left(left).top(top).w(width).h(height),
    ...LAYERS.map((layer, i) => div().absolute().top(top).w(width + slide).h(height)
      .left(left - slide)
      .loop("left", { from: i % 2 ? left : left - slide, to: i % 2 ? left - slide : left, period: layer.driftMs })
      .opacity(layer.fade[0])
      .loop("opacity", { from: layer.fade[0], to: layer.fade[1], period: layer.fadeMs })
      .child(image(`mods/hd-kanban/sky/${layer.file}`).size_full())),
  ];
}

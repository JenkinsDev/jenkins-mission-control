// The Dependencies view: a map for each group of linked cards, with the first
// work on the left and lines running to what it makes possible. Cards without
// links are listed under the maps. graph.js decides where everything goes.

import { div, PathBuilder } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { groupsOf, mapOf, rankOf, PRIORITIES } from "./graph.js";
import { linkedCard, readHover } from "./priority.js";
import { priorityColor, priorityName } from "./ui.js";

function depCard(view, t, card) {
  const rank = rankOf(card);
  const meta = [];
  if (rank < PRIORITIES.length) {
    meta.push(div().flex_none().text_color(priorityColor(t, rank)).child(priorityName(rank)));
  }
  meta.push(div().min_w(0).truncate().child(card.column));
  return linkedCard(view, t, card, meta).w(264).h(92).justify_between();
}

// Path points are shares of the map's size, so they hold at every app zoom.
function painter(map) {
  const x = (n) => `${(n / map.width * 100).toFixed(3)}%`;
  const y = (n) => `${(n / map.height * 100).toFixed(3)}%`;
  return {
    line({ points }) {
      const path = PathBuilder.stroke(1.5).move_to(x(points[0][0]), y(points[0][1]));
      for (let i = 0; i < points.length; i += 2) {
        const [ax, ay] = points[i], [bx, by] = points[i + 1];
        const half = (bx - ax) / 2;
        if (i > 0) path.line_to(x(ax), y(ay));
        path.cubic_bezier_to(x(bx), y(by), x(ax + half), y(ay), x(bx - half), y(by));
      }
      const [ex, ey] = points[points.length - 1];
      path.move_to(x(ex - 6), y(ey - 4)).line_to(x(ex), y(ey)).line_to(x(ex - 6), y(ey + 4));
      return path.build();
    },
    join(join) {
      return PathBuilder.stroke(2).dash_array([3, 3]).move_to(x(join.x), y(join.from)).line_to(x(join.x), y(join.to)).build();
    },
  };
}

function groupMap(view, t, cards, index) {
  const map = mapOf(view.model, cards);
  const paint = painter(map);
  const on = (a, b) => view.linked.has(a) && view.linked.has(b);
  const draw = (path, a, b, color) => globalThis.window
    .paint_path(path, !view.hovered ? color : on(a, b) ? t.accent : t.dim + "33")
    .absolute().left(0).top(0).size_full();
  return h_flex().id(`map-${index}`).w_full().h(map.height + 12).flex_none().items_start().overflow_x_scrollbar()
    .child(div().relative().flex_none().w(map.width).h(map.height)
      .children(map.lines.map((line) => draw(paint.line(line), line.before, line.after, t.muted + "99")))
      .children(map.joins.map((join) => draw(paint.join(join), join.a, join.b, t.accent)))
      .children(cards.map((card) => {
        const box = map.boxes.get(card.id);
        return depCard(view, t, card).absolute().left(box.x).top(box.y);
      })));
}

export function dependenciesView(view, t) {
  readHover(view);
  const { linked, single } = groupsOf(view.model);
  const parts = linked.map((cards, i) => groupMap(view, t, cards, i));
  if (!linked.length) {
    parts.push(v_flex().flex_none().gap(4)
      .child(div().text_size(13).text_color(t.foreground).child("No dependencies yet"))
      .child(div().text_size(12).text_color(t.muted).child("Open a card to choose what it needs.")));
  }
  if (single.length) {
    parts.push(v_flex().flex_none().gap(12)
      .when(linked.length > 0, (el) => el.child(div().text_size(13).font_semibold().text_color(t.muted).child("No dependencies")))
      .child(h_flex().w_full().flex_wrap().gap(12).items_start().children(single.map((card) => depCard(view, t, card)))));
  }
  return v_flex().id("dependencies-view").w_full().flex_1().min_h(0).px(24).pt(16).pb(20).gap(32)
    .overflow_y_scrollbar().children(parts);
}

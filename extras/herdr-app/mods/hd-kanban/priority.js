// The Priority view: one column for each priority, the most important on the
// left. Dragging a card to another column changes its priority. The order
// inside a column comes from the links and the board (graph.js), so a drag
// only picks the column.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { inPriority, linkedTo } from "./graph.js";
import { linkLine, priorityColor, priorityName } from "./ui.js";

// A card as the Priority and Dependencies views show it. Pointing at one fades
// the cards it isn't linked to.
export function linkedCard(view, t, card, meta) {
  const { model } = view;
  const faded = view.hovered && !view.drag && !view.linked.has(card.id);
  const waits = model.waiting.get(card.id).length > 0;
  return v_flex().id(`linked-card-${card.id}`).flex_none().px(12).py(10).gap(6).rounded(8)
    .bg(t.surface).border(1).border_color(t.border).cursor_pointer()
    .hover((s) => s.border_color(t.dim))
    .opacity(faded ? 0.3 : 1)
    .on_hover((over, cx) => view.hoverCard(card.id, over, cx))
    .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); view.cardMenu(card.id, cx); })
    .on_click((e, cx) => {
      cx.stop_propagation();
      if (view.suppressClick) { view.suppressClick = false; return; }
      if (e.modifiers?.alt) view.cardMenu(card.id, cx);
      else view.openCard(card.id);
    })
    .child(div().text_size(13).line_height("18px").text_color(waits ? t.muted : t.foreground)
      .whitespace_normal().max_h(36).overflow_hidden().child(card.title))
    .child(h_flex().min_w(0).gap(8).items_center().text_size(12).text_color(t.dim)
      .children(meta)
      .child(div().flex_1())
      .child(div().flex_none().child(card.id)));
}

// Finds what the pointed-at card is linked to. Call it before drawing the cards.
export function readHover(view) {
  if (!view.model.byId.has(view.hovered)) view.hovered = null;
  view.linked = view.hovered ? linkedTo(view.model, view.hovered) : new Set();
}

function priorityColumn(view, t, rank) {
  const cards = inPriority(view.model, rank);
  const drag = view.drag?.kind === "priority" ? view.drag : null;
  const target = drag?.overRank === rank;
  return v_flex().id(`priority-${rank}`).flex_1().min_w(220).max_w(340).h_full().min_h(0).rounded(10).overflow_hidden()
    .bg(t.chrome + "c4").border(1).border_color(target ? t.accent + "80" : t.border)
    .on_mouse_move((_e, cx) => view.priorityHover(rank, cx))
    .child(h_flex().h(42).flex_none().px(12).gap(8).items_center().bg(t.surface + "cc").border_b(1).border_color(t.border)
      .child(div().size(8).flex_none().rounded_full().bg(priorityColor(t, rank)))
      .child(div().min_w(0).truncate().text_size(13).font_semibold().text_color(t.foreground).child(priorityName(rank)))
      .child(h_flex().h(18).min_w(18).px(6).flex_none().items_center().justify_center().rounded(9)
        .bg(t.hover).text_size(11).text_color(t.muted).child(String(cards.length))))
    .child(v_flex().id(`priority-cards-${rank}`).w_full().flex_1().min_h(0).gap(8).p(8).overflow_y_scrollbar()
      .children(cards.map((card) => {
        const line = linkLine(t, view.model, card);
        return linkedCard(view, t, card, [div().min_w(0).truncate().child(card.column)])
          .w_full()
          .when(drag?.id === card.id, (el) => el.opacity(0.4))
          .when(line !== null, (el) => el.child(line))
          .on_mouse_down("left", (e) => { if (!e.modifiers?.alt) view.priorityDown(card, rank, e); });
      })));
}

export function priorityView(view, t) {
  readHover(view);
  return h_flex().id("priority-view").w_full().flex_1().min_h(0).items_stretch().gap(12)
    .px(24).pt(16).pb(20).overflow_x_scrollbar()
    .children([0, 1, 2, 3, 4].map((rank) => priorityColumn(view, t, rank)));
}

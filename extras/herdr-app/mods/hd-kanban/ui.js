// Small shared pieces for the kanban board and card dialog: buttons, the Inbox
// status mark, the text field frame, and the inline confirm box.

import { div } from "gpui-kit";
import { h_flex, v_flex, Input } from "gpui-base";

export function button(t, id, child, onClick, kind = "plain") {
  if (kind === "text") {
    return h_flex().id(id).h(28).px(8).flex_none().items_center().rounded(6).cursor_pointer()
      .text_size(12).text_color(t.dim)
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_click((_e, cx) => { cx.stop_propagation(); onClick(cx); })
      .child(child);
  }
  const primary = kind === "primary", danger = kind === "danger", ghost = kind === "ghost";
  return h_flex().id(id).h(28).px(ghost ? 0 : 12).when(ghost, (el) => el.w(28).justify_center()).flex_none().items_center().rounded(6)
    .text_size(12).cursor_pointer().border(1)
    .border_color(ghost ? "#00000000" : danger ? t.blocked + "80" : primary ? t.accent + "80" : t.border)
    .bg(ghost ? "#00000000" : danger ? t.blocked + "26" : primary ? t.accent + "26" : t.raised)
    .text_color(ghost ? t.dim : t.foreground)
    .hover((s) => s.border_color(t.dim).text_color(t.foreground))
    .on_click((_e, cx) => { cx.stop_propagation(); onClick(cx); })
    .child(child);
}

// The status mark from the Inbox card.
export function mark(t, status, size = 16) {
  const slot = h_flex().w(size).h(20).flex_none().items_center().justify_center();
  if (status === "working") return slot.child(div().size(9).flex_none().rounded_full().border(2).border_color(t.working));
  if (status === "blocked") return slot.child(div().size(8).rounded_full().bg(t.blocked));
  if (status === "done") return slot.child(div().size(8).rounded_full().bg(t.done));
  return slot.child(div().size(7).rounded_full().border(1.5).border_color(t.idle ?? t.dim));
}

export function inputField(t, state, focused) {
  return Input.new(state).h(32).px(10).items_center().rounded(6).border(1)
    .border_color(focused ? t.accent : t.input).bg(t.background).text_size(13).text_color(t.foreground);
}

export function confirmBox(t, { title, note, actions = [] }) {
  return v_flex().w_full().p(12).gap(8).rounded(8).bg(t.raised).border(1).border_color(t.border)
    .child(div().text_size(13).font_semibold().text_color(t.foreground).child(title))
    .when(Boolean(note), (el) => el.child(div().text_size(12).text_color(t.dim).child(note)))
    .child(h_flex().gap(8).flex_wrap().justify_end()
      .children(actions.map((a) => button(t, a.id, a.label, a.onClick, a.kind ?? "plain"))));
}

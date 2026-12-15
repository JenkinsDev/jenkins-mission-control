// A floating menu any of our mods can open at the pointer. It draws what it is
// given and reports the pick; the mod that opened it runs the action.
//
// Props: { token, title?, note?, items: [{ label, danger?, separated? }] }.
// A pick sets shared("hd-pop.pick") to { token, index } and closes the popup.
// Open it with a copy of hd-kanban/menu.js, which also sizes the popup.
// ↑/↓ move, Enter picks, Esc closes.

import { View, div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { props, closeOverlay, setShared, theme } from "herdr";

export default class Pop extends View {
  init(_props, cx) {
    this.at = -1; // nothing is picked by Enter until an arrow key moves
    this.handle = cx.focus_handle();
    this.handle.focus();
  }

  choose(index) {
    const { token, overlay } = props() ?? {};
    setShared("hd-pop.pick", { token, index });
    closeOverlay(overlay);
  }

  render() {
    const t = theme();
    const { title, note, items = [] } = props() ?? {};
    const count = items.length;
    return v_flex().id("pop").track_focus(this.handle).size_full().min_h(0).p(5).bg(t.popover).text_size(12.8)
      .on_key_down((e, cx) => {
        if (e.key === "escape") closeOverlay(props()?.overlay);
        else if (!count) return;
        else if (e.key === "down") this.at = (this.at + 1) % count;
        else if (e.key === "up") this.at = (Math.max(this.at, 0) + count - 1) % count;
        else if (e.key === "enter" && this.at >= 0) this.choose(this.at);
        else return;
        cx.stop_propagation();
        cx.notify();
      })
      .when(Boolean(title), (el) => el
        .child(v_flex().flex_none().px(8).pt(5).pb(6).gap(3)
          .child(div().font_semibold().text_color(t.foreground).truncate().child(title ?? ""))
          .when(Boolean(note), (head) => head.child(div().text_size(12).line_height("17px").text_color(t.dim)
            .whitespace_normal().child(note ?? ""))))
        .child(div().flex_none().mx(7).my(4).h(1).bg(t.border)))
      .children(items.map((item, i) => v_flex().flex_none()
        .when(Boolean(item.separated) && i > 0, (el) => el.child(div().mx(7).my(4).h(1).bg(t.border)))
        .child(h_flex().id(`pop-${i}`).h(31).px(8).rounded(7).items_center().cursor_pointer()
          .text_color(item.danger ? t.blocked : t.foreground)
          .when(i === this.at, (el) => el.bg(t.selected))
          .hover((s) => s.bg(t.hover))
          .on_click((_e, cx) => { cx.stop_propagation(); this.choose(i); })
          .child(div().flex_1().min_w(0).truncate().child(item.label)))));
  }
}

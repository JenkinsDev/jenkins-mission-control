// The Inbox: lead agents as state cards, grouped by what they need from you.
// Phase 1 placeholder: proves the layout loads.

import { View, div } from "gpui-kit";
import { v_flex } from "gpui-base";
import { agents, theme } from "herdr";

export default class Inbox extends View {
  init() {}

  render() {
    const t = theme();
    return v_flex().size_full().p(24).gap(8).bg(t.background).text_size(13).text_color(t.muted)
      .child(div().text_color(t.foreground).font_semibold().child("Inbox"))
      .child(div().child(`${agents().length} agents`));
  }
}

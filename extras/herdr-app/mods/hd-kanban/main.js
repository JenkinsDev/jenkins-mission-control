// The kanban view: the board by default, or the card dialog from props.

import { View } from "gpui-kit";
import { props } from "herdr";
import { Board } from "./board.js";
import { CardDialog } from "./card.js";

export default class Kanban extends View {
  init(_props, cx) {
    this.impl = props()?.view === "card" ? new CardDialog(cx) : new Board(cx);
  }

  render(cx) {
    return this.impl.render(cx);
  }
}

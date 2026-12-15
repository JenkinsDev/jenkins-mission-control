// The archived panel: archived cards for the shown project and archived
// projects, each with Restore; archived projects also Delete with confirm.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { button, confirmBox } from "./ui.js";

export function projectDeleteConfirm(t, project, onCancel, onConfirm) {
  return confirmBox(t, {
    title: `Delete ${project.name}?`,
    note: `Its ${project.cards ?? 0} cards and their notes are deleted too. This can't be undone.`,
    actions: [
      { id: `project-del-cancel-${project.id}`, label: "Cancel", onClick: (cx) => onCancel(cx) },
      { id: `project-del-ok-${project.id}`, label: "Delete", kind: "danger", onClick: (cx) => onConfirm(cx) },
    ],
  });
}

function sectionHead(t, title, count) {
  return h_flex().h(32).flex_none().gap(8).items_center()
    .child(div().text_size(14).font_semibold().text_color(t.muted).child(title))
    .child(div().text_size(12).text_color(t.dim).child(String(count)));
}

function archivedCardRow(board, t, card, cx) {
  return h_flex().id(`archived-card-${card.id}`).w_full().p(10).gap(10).items_center().rounded(8)
    .bg(t.surface).border(1).border_color(t.border).cursor_pointer()
    .hover((s) => s.border_color(t.dim))
    .on_click((_e, cx) => { cx.stop_propagation(); board.openCard(card.id); })
    .child(div().flex_none().text_size(12).text_color(t.dim).child(card.id))
    .child(div().flex_1().min_w(0).truncate().text_size(13).text_color(t.foreground).child(card.title))
    .child(button(t, `archived-card-restore-${card.id}`, "Restore",
      (cx) => board.restoreCard(card.id, cx)));
}

function archivedProjectRow(board, t, project, cx) {
  const confirming = board.confirm?.kind === "project" && board.confirm.id === project.id;
  const count = project.cards ?? 0;
  return v_flex().id(`archived-project-${project.id}`).flex_none().gap(6)
    .child(h_flex().w_full().p(10).gap(10).items_center().rounded(8)
      .bg(t.surface).border(1).border_color(t.border)
      .child(div().flex_1().min_w(0).truncate().text_size(13).text_color(t.foreground).child(project.name))
      .child(div().flex_none().text_size(12).text_color(t.dim).child(`${count} card${count === 1 ? "" : "s"}`))
      .child(button(t, `archived-project-restore-${project.id}`, "Restore",
        (cx) => board.restoreProject(project, cx)))
      .child(button(t, `archived-project-delete-${project.id}`, "Delete", (cx) => {
        board.confirm = { kind: "project", id: project.id };
        cx.notify();
      }, "danger")))
    .when(confirming, (el) => el.child(projectDeleteConfirm(t, project,
      (cx) => { board.confirm = null; cx.notify(); },
      (cx) => { board.confirm = null; cx.notify(); board.removeProject(project, cx); })));
}

export function renderArchived(board, t, cx) {
  const cards = board.board?.archived ?? [];
  const projects = board.archivedProjects ?? [];
  const parts = [
    h_flex().flex_none().items_center()
      .child(button(t, "archived-back", "Back to board", (cx) => {
        board.showArchived = false;
        cx.notify();
      }, "text")),
  ];
  if (cards.length) {
    parts.push(v_flex().flex_none().gap(8)
      .child(sectionHead(t, "Archived cards", cards.length))
      .children(cards.map((card) => archivedCardRow(board, t, card, cx))));
  }
  if (projects.length) {
    parts.push(v_flex().flex_none().gap(8)
      .child(sectionHead(t, "Archived projects", projects.length))
      .children(projects.map((project) => archivedProjectRow(board, t, project, cx))));
  }
  return v_flex().id("archived-panel").w_full().flex_1().min_h(0).px(24).pt(16).pb(20).gap(24)
    .overflow_y_scrollbar().children(parts);
}

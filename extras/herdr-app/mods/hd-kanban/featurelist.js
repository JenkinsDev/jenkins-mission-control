// The Features popover in the project row: the project's features grouped by
// state, New feature, Archive with a confirm, and the archived ones with
// Restore. Picking a feature filters the board to its cards. The state line and
// the New feature form are shared with the card dialog. features.js holds the
// rules; this file only draws.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex, InputState, Popover } from "gpui-base";
import { button, inputField } from "./ui.js";
import { featureGroups, lookCount, stateText, lastLine, archivedLine, archiveNote, needsLook } from "./features.js";

const icon = (name, size = 14) => svg(`mods/workspace-chrome/${name}.svg`).size(size);
export const layers = (size = 14) => svg("mods/hd-kanban/layers.svg").size(size);
const withIcon = (el, label) => h_flex().gap(6).items_center().child(el).child(label);

// A feature's state as a mark and words: a dot for Active, the done blue for
// Nothing left, a clock in the normal text colour for Stale.
export function stateLine(t, feature, size = 12) {
  const text = stateText(feature);
  const line = h_flex().flex_none().gap(5).items_center().text_size(size);
  if (feature.state === "nothing_left") return line.text_color(t.done).child(icon("circle-check", 13)).child(text);
  if (feature.state === "stale") return line.text_color(t.foreground).child(icon("clock", 13).text_color(t.muted)).child(text);
  if (feature.state === "no_cards") return line.text_color(t.dim).child(text);
  return line.text_color(t.muted).child(div().size(7).flex_none().rounded_full().bg(t.working)).child(text);
}

// The folder name and title fields of New feature. `onSubmit(cx)` runs on Enter.
export function featureFields(onSubmit) {
  const fields = {
    slug: InputState.new({ placeholder: "feature-flow" }),
    title: InputState.new({ placeholder: "Feature flow" }),
    slugFocused: false,
    titleFocused: false,
  };
  for (const key of ["slug", "title"]) {
    const state = fields[key];
    state.on("focus", (_e, cx) => { fields[`${key}Focused`] = true; cx.notify(); });
    state.on("blur", (_e, cx) => { fields[`${key}Focused`] = false; cx.notify(); });
    state.on("submit", (_e, cx) => onSubmit(cx));
  }
  return fields;
}

// Empties the fields and puts the cursor in the folder name.
export function resetFields(fields, cx, stillOpen) {
  fields.slug.set_value("");
  fields.title.set_value("");
  cx.timer.after(50, () => { if (stillOpen()) fields.slug.focus(); });
}

// The trimmed values, or the message when one is missing.
export function readFields(fields) {
  const slug = (fields.slug.value() ?? "").trim();
  const title = (fields.title.value() ?? "").trim();
  return { slug, title, missing: !slug || !title ? "Give it a folder name and a title." : "" };
}

const fieldLabel = (t, text, input) => v_flex().flex_none().gap(4)
  .child(div().text_size(11).text_color(t.muted).child(text)).child(input);

// The New feature form. The server's message shows in place of the hint.
export function featureForm(t, id, fields, error, cancel, create) {
  return v_flex().id(id).flex_none().gap(10)
    .child(div().text_size(13).font_semibold().text_color(t.foreground).child("New feature"))
    .child(fieldLabel(t, "Folder name", inputField(t, fields.slug, fields.slugFocused).w_full()))
    .child(fieldLabel(t, "Title", inputField(t, fields.title, fields.titleFocused).w_full()))
    .child(error
      ? div().text_size(12).line_height("17px").text_color(t.blocked).whitespace_normal().child(error)
      : div().text_size(12).line_height("17px").text_color(t.muted).whitespace_normal()
        .child("The folder name is the folder under features/ in the repo."))
    .child(h_flex().flex_none().gap(8).justify_end()
      .child(button(t, `${id}-cancel`, "Cancel", cancel))
      .child(button(t, `${id}-create`, "Create", create, "primary")));
}

const sectionHead = (t, title, count) => h_flex().flex_none().gap(6).items_center().px(10).pt(10).pb(4)
  .text_size(11).font_semibold().text_color(t.muted)
  .child(title).child(div().font_normal().text_color(t.dim).child(String(count)));

function featureRow(board, t, feature) {
  const on = board.featureSlug === feature.slug;
  const last = lastLine(feature);
  return h_flex().id(`feature-${feature.id}`).w_full().flex_none().gap(8).items_start().px(10).py(9).rounded(8).cursor_pointer()
    .when(on, (el) => el.bg(t.selected))
    .when(!on && needsLook(feature), (el) => el.bg("#ffffff08"))
    .hover((s) => s.bg(t.hover))
    .on_click((_e, cx) => { cx.stop_propagation(); board.filterTo(feature.slug, cx); })
    .child(v_flex().flex_1().min_w(0).gap(2)
      .child(div().min_w(0).truncate().text_size(13).font_medium().text_color(t.foreground).child(feature.title))
      .child(div().min_w(0).truncate().text_size(12).text_color(t.dim).child(feature.slug))
      .child(stateLine(t, feature))
      .when(last !== "", (el) => el.child(div().text_size(12).text_color(t.dim).child(last))))
    .child(button(t, `feature-archive-${feature.id}`, icon("archive"),
      (cx) => board.askArchiveFeature(feature, cx), "ghost").tooltip(`Archive ${feature.title}`));
}

function listPane(board, t, features) {
  const archived = board.board?.archived_features ?? [];
  const groups = featureGroups(features);
  const rows = groups.flatMap((group) => [
    sectionHead(t, group.title, group.features.length),
    ...group.features.map((feature) => featureRow(board, t, feature)),
  ]);
  if (!rows.length) {
    rows.push(div().px(10).py(10).text_size(12).text_color(t.dim).whitespace_normal()
      .child("No features yet. A feature is a folder under features/ in the repo."));
  }
  return v_flex().flex_none()
    .child(v_flex().id("features-list").w_full().max_h(460).p(6).overflow_y_scrollbar().children(rows))
    .child(v_flex().flex_none().p(6).border_t(1).border_color(t.border)
      .child(button(t, "features-archived",
        h_flex().gap(6).items_center().child(icon("archive", 13)).child("Archived")
          .child(div().text_color(t.dim).child(String(archived.length))),
        (cx) => board.showFeaturePane("archived", cx), "text")));
}

function archivedPane(board, t) {
  const archived = board.board?.archived_features ?? [];
  const rows = archived.map((feature) => h_flex().id(`feature-archived-${feature.id}`).flex_none().mx(4).mb(6)
    .gap(10).items_center().px(10).py(9).rounded(8).bg(t.surface).border(1).border_color(t.border)
    .child(v_flex().flex_1().min_w(0).gap(1)
      .child(div().min_w(0).truncate().text_size(12.5).text_color(t.foreground).child(feature.title))
      .child(div().min_w(0).truncate().text_size(11.5).text_color(t.dim).child(archivedLine(feature))))
    .child(button(t, `feature-restore-${feature.id}`, "Restore", (cx) => board.restoreFeature(feature, cx))));
  return v_flex().id("features-archived-list").w_full().max_h(520).p(6).overflow_y_scrollbar()
    .child(h_flex().flex_none().px(4).pt(4).pb(8)
      .child(button(t, "features-back", withIcon(icon("chevron-left", 13), "Back"),
        (cx) => board.showFeaturePane("list", cx), "text")))
    .child(sectionHead(t, "Archived features", archived.length))
    .children(rows.length ? rows : [div().px(10).py(4).text_size(12).text_color(t.dim).child("No archived features.")]);
}

function archivePane(board, t, feature) {
  return v_flex().flex_none().p(14).gap(10)
    .child(div().text_size(13).font_semibold().text_color(t.foreground).whitespace_normal().child(`Archive ${feature.title}?`))
    .child(div().text_size(12).line_height("17px").text_color(t.muted).whitespace_normal().child(archiveNote(feature)))
    .child(h_flex().flex_none().gap(8).justify_end()
      .child(button(t, "feature-archive-cancel", "Cancel", (cx) => board.showFeaturePane("list", cx)))
      .child(button(t, "feature-archive-confirm", "Archive", (cx) => board.archiveFeature(feature, cx), "danger")));
}

function panel(board, t, features) {
  const pane = board.featurePane;
  const archiving = pane.startsWith("archive:") ? features.find((f) => String(f.id) === pane.slice(8)) : null;
  let body;
  if (pane === "new") {
    body = v_flex().flex_none().p(14).child(featureForm(t, "feature-new", board.featureFields, board.featureError,
      (cx) => board.showFeaturePane("list", cx), (cx) => board.createFeature(cx)));
  } else if (pane === "archived") body = archivedPane(board, t);
  else if (archiving) body = archivePane(board, t, archiving);
  else body = listPane(board, t, features);
  const head = h_flex().h(42).flex_none().pl(12).pr(6).gap(8).items_center().border_b(1).border_color(t.border)
    .child(div().flex_1().text_size(13).font_semibold().text_color(t.foreground).child("Features"))
    .child(button(t, "features-new", withIcon(icon("plus"), "New"), (cx) => board.showFeaturePane("new", cx)))
    .child(button(t, "features-close", icon("x"), (cx) => board.setFeaturesOpen(false, cx), "ghost"));
  return v_flex().id("features-panel").w(340).rounded(10).overflow_hidden().bg(t.popover)
    .border(1).border_color("#ffffff1f").shadow_lg().text_size(13)
    .child(head).child(body);
}

// The Features button with the count of features needing a look, and its popover.
export function featuresButton(board, t) {
  const features = board.board?.features ?? [];
  const open = board.featuresOpen;
  const count = lookCount(features);
  const trigger = h_flex().id("features-toggle").h(28).px(8).gap(6).flex_none().items_center().rounded(6).cursor_pointer()
    .text_size(12).text_color(open ? t.foreground : t.dim)
    .when(open, (el) => el.bg(t.hover))
    .hover((s) => s.bg(t.hover).text_color(t.foreground))
    .child(layers()).child("Features")
    .when(count > 0, (el) => el.child(h_flex().h(16).min_w(16).px(5).items_center().justify_center().rounded(8)
      .bg(t.foreground + "26").text_size(11).text_color(t.foreground).child(String(count))));
  return Popover.new("features").anchor("top_right").open(open)
    .on_open_change((now, cx) => board.setFeaturesOpen(now, cx))
    .trigger(trigger)
    .content(panel(board, t, features));
}

// The chip naming the feature the board is filtered to, with a way back to all cards.
export function filterChip(board, t, feature) {
  return h_flex().id("feature-filter").h(28).pl(10).pr(6).gap(6).flex_none().items_center().rounded(6)
    .border(1).border_color(t.accent + "80").bg(t.accent + "1f").text_size(12).text_color(t.foreground)
    .child(div().max_w(220).truncate().child(feature.title))
    .child(h_flex().id("feature-filter-clear").size(18).flex_none().items_center().justify_center().rounded(4).cursor_pointer()
      .text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground))
      .tooltip("Show all cards")
      .on_click((_e, cx) => { cx.stop_propagation(); board.filterTo(null, cx); })
      .child(icon("x", 12)));
}

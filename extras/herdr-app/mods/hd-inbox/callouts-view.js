// Drawing and actions for callouts in the Inbox: rows on an agent's card and
// the card for pending callouts from closed agents. The pure rules live in
// callouts.js, and api.js holds every request to the kanban server.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex, TextareaState, Textarea, TextView } from "gpui-base";
import { hc } from "herdr";
import { patchCallout } from "./api.js";
import { ageText, answerMessage, hasOpenDecision, pickedText, replyMessage } from "./callouts.js";

// Plain UI state kept on the Inbox view. Created in an event handler, never
// during render (the text state needs a live host call).
function uiOf(host) {
  if (!host.calloutUi) {
    host.calloutUi = {
      open: null,
      composing: null, // { id, kind: "answer" | "reply" }
      selected: null, // { id, indexes } of the chosen options on an open decision
      input: null,
      errorId: null,
      error: "",
      busy: false,
    };
  }
  return host.calloutUi;
}

function dropInput(ui) {
  if (ui.input) {
    try { ui.input.release(); } catch {}
    ui.input = null;
  }
}

function clearComposer(ui) {
  dropInput(ui);
  ui.composing = null;
  ui.selected = null;
  ui.errorId = null;
  ui.error = "";
}

function failureText(res) {
  const raw = [res?.stderr, res?.stdout]
    .map((s) => String(s ?? "").trim())
    .find(Boolean) ?? "";
  if (!raw) return "Couldn't send the message.";
  try {
    const data = JSON.parse(raw);
    const message = data?.error?.message ?? data?.message;
    if (typeof message === "string" && message) return message;
  } catch {}
  return raw.replace(/\s*\r?\n\s*/g, " ").trim();
}

function startCompose(host, c, kind, cx) {
  const ui = uiOf(host);
  dropInput(ui);
  const input = TextareaState.new({
    placeholder: kind === "reply" ? "Your reply" : "Your answer",
    rows: 2,
  });
  ui.input = input;
  ui.composing = { id: c.id, kind };
  ui.selected = null;
  ui.open = c.id;
  ui.errorId = null;
  ui.error = "";
  cx.notify();
  cx.timer.after(100, () => { if (ui.input === input) input.focus(); });
}

function cancelCompose(host, cx) {
  const ui = uiOf(host);
  clearComposer(ui);
  cx.notify();
}

function toggleOpen(host, c, cx) {
  const ui = uiOf(host);
  const opening = ui.open !== c.id;
  ui.open = opening ? c.id : null;
  ui.selected = null;
  if (!opening && ui.composing?.id === c.id) clearComposer(ui);
  cx.notify();
}

function selectOption(host, c, index, cx) {
  const ui = uiOf(host);
  if (ui.busy) return;
  clearComposer(ui);
  // A multi-select decision toggles each option; otherwise one replaces another.
  const current = ui.selected?.id === c.id ? ui.selected.indexes : [];
  const indexes = c.multiple
    ? (current.includes(index) ? current.filter((i) => i !== index) : [...current, index])
    : [index];
  ui.selected = indexes.length > 0 ? { id: c.id, indexes } : null;
  ui.open = c.id;
  cx.notify();
}

function removePending(host, id) {
  if (Array.isArray(host.callouts)) host.callouts = host.callouts.filter((x) => x.id !== id);
}

// Send Answer or Reply to a live agent, or record the answer on the closed
// agents card, then close the decision or mark the note read. A selected
// option is sent as the answer text by the same path as a typed answer.
function send(host, c, address, cx) {
  const ui = uiOf(host);
  if (ui.busy) return;
  const picked = pickedText(c, ui.selected);
  const kind = picked != null ? "answer" : ui.composing?.kind;
  const input = picked != null ? null : ui.input;
  const text = (picked != null ? picked : input?.value() ?? "").trim();
  if (!text) return;
  const closed = !address;
  ui.busy = true;
  ui.errorId = null;
  ui.error = "";
  cx.notify();
  cx.spawn(async (cx) => {
    try {
      if (kind === "reply") {
        if (!closed) {
          const res = await hc(["send", address, replyMessage(c, text)]);
          if (res?.code !== 0) throw new Error(failureText(res));
        }
        await patchCallout(c.id, { read: true });
      } else {
        if (!closed) {
          const res = await hc(["send", address, answerMessage(c, text)]);
          if (res?.code !== 0) throw new Error(failureText(res));
        }
        await patchCallout(c.id, { answer: text });
      }
      ui.busy = false;
      if (ui.composing?.id === c.id) clearComposer(ui);
      if (ui.selected?.id === c.id) ui.selected = null;
      if (ui.open === c.id) ui.open = null;
      removePending(host, c.id);
      cx.notify();
    } catch (e) {
      ui.busy = false;
      ui.errorId = c.id;
      ui.error = e?.message ?? String(e);
      cx.notify();
    }
  });
}

function patch(host, c, body, cx) {
  const ui = uiOf(host);
  if (ui.busy) return;
  ui.busy = true;
  ui.errorId = null;
  ui.error = "";
  cx.notify();
  cx.spawn(async (cx) => {
    try {
      await patchCallout(c.id, body);
      ui.busy = false;
      if (ui.composing?.id === c.id) clearComposer(ui);
      if (ui.selected?.id === c.id) ui.selected = null;
      if (ui.open === c.id) ui.open = null;
      removePending(host, c.id);
      cx.notify();
    } catch (e) {
      ui.busy = false;
      ui.errorId = c.id;
      ui.error = e?.message ?? String(e);
      cx.notify();
    }
  });
}

function errorLine(t, text) {
  return div().min_w(0).whitespace_normal().text_size(12).text_color(t.blocked).child(text);
}

// One choice of a decision: a row as wide as the panel, its label on the left
// and free to wrap. The chosen one takes the accent border and tint.
// A box on a multi-select option, ticked when it's chosen.
function checkBox(t, on) {
  return h_flex().size(14).flex_none().items_center().justify_center().rounded(3).border(1)
    .border_color(on ? t.accent : t.dim).bg(on ? t.accent : t.surface)
    .when(on, (el) => el.child(svg("mods/workspace-chrome/check.svg").size(10).text_color(t.surface)));
}

function optionButton(t, id, label, primary, onClick, multiple = false) {
  return h_flex().id(id).w_full().min_w(0).min_h(32).px(12).py(7).gap(8).items_center().rounded(8)
    .text_size(13).cursor_pointer().border(1)
    .border_color(primary ? t.accent : t.border)
    .bg(primary ? t.accent + "26" : t.surface)
    .text_color(t.foreground)
    .hover((s) => s.border_color(primary ? t.accent : t.dim))
    .on_click((_e, cx) => { cx.stop_propagation(); onClick(cx); })
    .when(multiple, (el) => el.child(checkBox(t, primary)))
    .child(div().flex_1().min_w(0).whitespace_normal().line_height("18px").child(label));
}

// The body rendered as Markdown, as the kanban card dialog shows notes.
function bodyText(t, c) {
  return div().w_full().min_w(0).text_size(13).line_height("19px").text_color(t.foreground)
    .child(TextView.markdown(`callout-md-${c.id}`, c.body.trim()).raw_html(false));
}

// One callout as its own panel: a stripe in its kind's colour, the title on
// its own line with the details under it, and when open the body and actions
// inside the same panel, on the title's left edge.
function calloutRow(t, host, c, address, now) {
  const ui = host.calloutUi;
  const open = ui?.open === c.id;
  const composing = ui?.composing?.id === c.id ? ui.composing.kind : null;
  const error = ui?.errorId === c.id ? ui.error : "";
  const closedAgent = !address;
  const decision = c.kind === "decision";
  const options = decision && Array.isArray(c.options) && c.options.length > 0 ? c.options : null;
  const picked = options && ui?.selected?.id === c.id ? ui.selected.indexes : [];
  const pickedOption = options ? pickedText(c, ui?.selected) : null;
  const tone = decision ? t.blocked : t.done;

  const meta = h_flex().min_w(0).gap(6).flex_wrap().text_size(12).text_color(t.dim)
    .child(div().flex_none().text_color(tone).child(decision ? "Decision" : "Note"))
    .child(div().flex_none().child("·"))
    .child(div().flex_none().child(ageText(c.created_at, now)))
    .when(Boolean(c.card), (el) => el
      .child(div().flex_none().child("·"))
      .child(div().flex_none().child(c.card)));

  const head = h_flex().id(`callout-${c.id}`).w_full().min_w(0).px(12).py(10).gap(10).items_start().cursor_pointer()
    .hover((s) => s.bg(t.hover))
    .on_click((_e, cx) => { cx.stop_propagation(); toggleOpen(host, c, cx); })
    .child(v_flex().flex_1().min_w(0).gap(2)
      .child(div().min_w(0).whitespace_normal().text_size(13).font_semibold().text_color(t.foreground).child(c.title))
      .child(meta))
    .child(h_flex().h(20).flex_none().items_center()
      .child(svg(`mods/workspace-chrome/chevron-${open ? "down" : "right"}.svg`).size(14).text_color(t.dim)));

  const panel = (inner) => h_flex().id(`callout-row-${c.id}`).w_full().min_w(0).rounded(8).overflow_hidden()
    .bg(t.raised).border(1).border_color(t.border)
    .child(div().w(3).h_full().flex_none().bg(tone))
    .child(inner);

  if (!open) return panel(v_flex().flex_1().min_w(0).child(head));

  const actions = [];
  if (decision) {
    if (options) {
      actions.push(host.button(t, `callout-other-${c.id}`, "Other answer", (cx) => startCompose(host, c, "answer", cx)));
    } else {
      actions.push(closedAgent
        ? host.button(t, `callout-record-${c.id}`, "Record answer", (cx) => startCompose(host, c, "answer", cx), "primary")
        : host.button(t, `callout-answer-${c.id}`, "Answer", (cx) => startCompose(host, c, "answer", cx), "primary"));
    }
    actions.push(host.button(t, `callout-close-${c.id}`, "Close", (cx) => patch(host, c, { closed: true }, cx)));
  } else {
    if (!closedAgent) actions.push(host.button(t, `callout-reply-${c.id}`, "Reply", (cx) => startCompose(host, c, "reply", cx), "primary"));
    actions.push(host.button(t, `callout-read-${c.id}`, "Mark read", (cx) => patch(host, c, { read: true }, cx)));
  }

  const input = composing ? ui?.input : null;
  const composer = input
    ? v_flex().min_w(0).gap(8)
      .child(Textarea.new(input).w_full().min_w(0).h(64).px(10).py(8).rounded(6).border(1)
        .border_color(t.border).bg(t.surface).text_size(13).text_color(t.foreground))
      .when(Boolean(error), (el) => el.child(errorLine(t, error)))
      .child(h_flex().gap(8)
        .child(host.button(t, `callout-send-${c.id}`, "Send", (cx) => send(host, c, address, cx), "primary"))
        .child(host.button(t, `callout-cancel-${c.id}`, "Cancel", (cx) => cancelCompose(host, cx))))
    : null;

  // The choices as a list, one per row at the panel's full width, as on the
  // phone. The buttons for acting on the decision sit in a row under them.
  const optionList = options
    ? v_flex().w_full().min_w(0).gap(6).children(options.map((option, index) =>
      optionButton(t, `callout-option-${c.id}-${index}`, option, picked.includes(index),
        (cx) => selectOption(host, c, index, cx), c.multiple === true)))
    : null;

  const optionComposer = !composer && pickedOption != null
    ? v_flex().min_w(0).gap(8)
      .when(Boolean(error), (el) => el.child(errorLine(t, error)))
      .child(h_flex().gap(8)
        .child(host.button(t, `callout-send-${c.id}`, "Send", (cx) => send(host, c, address, cx), "primary"))
        .child(host.button(t, `callout-cancel-${c.id}`, "Cancel", (cx) => cancelCompose(host, cx))))
    : null;

  const details = v_flex().w_full().min_w(0).px(12).pt(10).pb(12).gap(12).border_t(1).border_color(t.border)
    .when(Boolean(c.body?.trim()), (el) => el.child(bodyText(t, c)))
    .when(Boolean(optionList), (el) => el.child(optionList))
    .when(!composer && !optionComposer, (el) => el.child(h_flex().gap(8).flex_wrap().children(actions)))
    .when(Boolean(error) && !composer && !optionComposer, (el) => el.child(errorLine(t, error)))
    .when(Boolean(optionComposer), (el) => el.child(optionComposer))
    .when(Boolean(composer), (el) => el.child(composer));

  return panel(v_flex().flex_1().min_w(0).child(head).child(details));
}

// A click anywhere in the callout area, gaps included, stays here. Without
// this it reaches the agent card behind and opens the agent.
const swallow = (el) => el.on_click((_e, cx) => cx.stop_propagation());

// That agent's pending callouts on its card, under the doing line. They take
// the card's full width, since a lane's card is only about 280 wide inside.
export function calloutBlock(t, host, callouts, address) {
  if (!callouts?.length) return null;
  const now = Date.now();
  return swallow(v_flex().id(`callouts-${address}`).w_full().min_w(0).mt(12).gap(8).cursor_default())
    .children(callouts.map((c) => calloutRow(t, host, c, address, now)));
}

// The extra card for pending callouts whose agent is not a live lead agent.
export function closedAgentsCard(t, host, callouts) {
  if (!callouts?.length) return null;
  const now = Date.now();
  const stripe = hasOpenDecision(callouts) ? t.blocked : t.done;
  return h_flex().id("card-closed-agents").w_full().rounded(8).overflow_hidden().bg(t.surface).border(1).border_color(t.border)
    .child(div().w(3).h_full().flex_none().bg(stripe))
    .child(v_flex().flex_1().min_w(0).p(12)
      .child(div().min_w(0).whitespace_normal().text_size(13).font_semibold().text_color(t.foreground).child("From closed agents"))
      .child(div().mt(2).text_size(12).text_color(t.dim).child("Their terminals are closed, so an answer is only recorded."))
      .child(swallow(v_flex().id("callouts-closed").mt(12).min_w(0).gap(8))
        .children(callouts.map((c) => calloutRow(t, host, c, null, now)))));
}

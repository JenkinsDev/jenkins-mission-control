// Checklist items, tags and card history: the labels and the words shown for
// them. Nothing is drawn here. Tested by
// extras/herdr-app/mods/hd-kanban/test/items.test.mjs.

const KIND_LABELS = {
  todo: "",
  check: "Check",
  human_check: "Your check",
};

// The choices of the add row. A todo has no label on an item row, but its
// choice still needs a name.
export const KIND_CHOICES = [
  { value: "todo", label: "To-do" },
  { value: "check", label: "Check" },
  { value: "human_check", label: "Your check" },
];

const TAG_LABELS = {
  needs_verification: "Needs verification",
  decision: "Decision",
};

// A todo shows no label. An unknown kind keeps its own text.
export function kindLabel(kind) {
  if (kind == null) return "";
  return KIND_LABELS[kind] ?? String(kind);
}

// The tag's words on a card. An unknown tag keeps its own text.
export function tagLabel(tag) {
  if (tag == null) return "";
  return TAG_LABELS[tag] ?? String(tag);
}

// The count of a card's items: how many are done or skipped, then the total.
// A summary carries { done, total }, a card carries the list itself. An empty
// or missing list has no count.
export function countText(items) {
  let done = 0;
  let total = 0;
  if (Array.isArray(items)) {
    total = items.length;
    done = items.filter((item) => item?.state === "done" || item?.state === "skipped").length;
  } else if (items && typeof items === "object") {
    done = Number(items.done ?? 0);
    total = Number(items.total ?? 0);
  }
  return total > 0 ? `${done}/${total}` : "";
}

// Who an actor is in the words of the view: You for the user, the agent's
// address for an agent, and nothing when no actor was recorded.
export function actorText(actor) {
  if (actor == null || actor === "") return "";
  return actor === "user" ? "You" : String(actor);
}

// The second line of an item row: who closed a done item and its note when it
// has one, or Skipped for a skipped item. An open item has none.
export function itemStatus(item) {
  if (!item) return "";
  if (item.state === "skipped") {
    return item.note ? `Skipped: ${item.note}` : "Skipped";
  }
  if (item.state === "done") {
    const who = actorText(item.done_by);
    if (who && item.note) return `${who}: ${item.note}`;
    return who || item.note || "";
  }
  return "";
}

// A history row's two parts: who did it and what happened. An unknown event
// kind shows its own text.
export function historyRow(event) {
  const who = actorText(event?.actor);
  const detail = event?.detail ?? {};
  const kind = event?.kind ?? "";
  let what;
  switch (kind) {
    case "created": what = "Created"; break;
    case "moved": what = `Moved from ${detail.from ?? ""} to ${detail.to ?? ""}`; break;
    case "claimed": what = `Claimed by ${detail.agent ?? ""}`; break;
    case "released": what = `Released by ${detail.agent ?? ""}`; break;
    case "archived": what = "Archived"; break;
    case "restored": what = "Restored"; break;
    case "item_done": what = `Ticked ${detail.text ?? ""}`; break;
    case "item_skipped": what = `Skipped ${detail.text ?? ""}`; break;
    case "item_reopened": what = `Reopened ${detail.text ?? ""}`; break;
    default: what = kind;
  }
  return { who, what };
}

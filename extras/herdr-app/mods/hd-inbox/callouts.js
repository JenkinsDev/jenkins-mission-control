// Callout logic with no drawing code: grouping by agent, open decisions,
// the doing-line sentence, ages in words, and the messages sent to agents.

const isOpenDecision = (c) => c?.kind === "decision" && !c.closed_at;
const kindRank = (c) => (c.kind === "decision" ? 0 : 1);

function orderCallouts(list) {
  return list.sort((a, b) =>
    (kindRank(a) - kindRank(b))
    || ((a.created_at ?? 0) - (b.created_at ?? 0))
    || ((a.id ?? 0) - (b.id ?? 0)));
}

// Groups pending callouts by their live lead agent address, with decisions
// first and oldest first within each kind. Callouts from any other address
// go in the list for closed agents.
export function groupCallouts(callouts, liveAgents = []) {
  const live = new Set(liveAgents ?? []);
  const byAgent = new Map();
  for (const address of live) byAgent.set(address, []);
  const closed = [];
  for (const c of callouts ?? []) {
    if (live.has(c.agent)) byAgent.get(c.agent).push(c);
    else closed.push(c);
  }
  for (const list of byAgent.values()) orderCallouts(list);
  orderCallouts(closed);
  return { byAgent, closed };
}

export function hasOpenDecision(list = []) {
  return list.some(isOpenDecision);
}

// The doing line for an agent with open decisions, or "" when there are none.
// Takes the callouts list or a count.
export function decisionsLine(value) {
  const n = Array.isArray(value)
    ? value.filter(isOpenDecision).length
    : Math.max(0, Number(value) || 0);
  if (n === 0) return "";
  if (n === 1) return "1 decision is waiting for you";
  return `${n} decisions are waiting for you`;
}

export function ageText(ms, now = Date.now()) {
  if (!ms) return "just now";
  const s = Math.max(0, (now - ms) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) {
    const n = Math.floor(s / 3600);
    return `${n} ${n === 1 ? "hour" : "hours"} ago`;
  }
  const n = Math.floor(s / 86400);
  return `${n} ${n === 1 ? "day" : "days"} ago`;
}

export function answerMessage(callout, text) {
  return `Answer to your decision #${callout.id} "${callout.title}": ${text}`;
}

export function replyMessage(callout, text) {
  return `About your note #${callout.id} "${callout.title}": ${text}`;
}

// The chosen options as answer text, in the decision's own order and joined
// with ", " as the contract says, or null when none is chosen.
export function pickedText(c, selected) {
  if (selected?.id !== c.id || !Array.isArray(c.options)) return null;
  const chosen = c.options.filter((_option, i) => selected.indexes.includes(i));
  return chosen.length > 0 ? chosen.join(", ") : null;
}

// The selection after a click on option `index` of decision `c`. A
// multi-select decision toggles the option; otherwise it replaces the pick.
// Null when nothing is left chosen.
export function nextSelection(c, selected, index) {
  const current = selected?.id === c.id ? selected.indexes : [];
  const indexes = c.multiple === true
    ? (current.includes(index) ? current.filter((i) => i !== index) : [...current, index])
    : [index];
  return indexes.length > 0 ? { id: c.id, indexes } : null;
}

export const ALERT_DELAY_MS = 10 * 1000;
const PUSH_INTERVAL_MS = 1000;

function cleanTitle(title) {
  return String(title ?? '')
    .replace(/^[^\p{L}\p{N}]+/u, '')
    .replace(/^OC \| /, '')
    .trim();
}

function terminalName(terminal, spacesById) {
  if (typeof terminal.name === 'string' && terminal.name) return terminal.name;
  const title = cleanTitle(terminal.title);
  if (title) return title;
  if (typeof terminal.program === 'string' && terminal.program) return terminal.program;
  const space = spacesById.get(terminal.space);
  const tab = space?.tabs?.find((entry) => entry.id === terminal.tab);
  if (typeof tab?.name === 'string' && tab.name) return tab.name;
  return typeof terminal.address === 'string' ? terminal.address : '';
}

function helperAddresses(terminals) {
  const addresses = new Set();
  for (const terminal of terminals) {
    if (terminal && typeof terminal.address === 'string') addresses.add(terminal.address);
  }
  const nested = new Set();
  for (const terminal of terminals) {
    if (!terminal || !terminal.parent) continue;
    if (addresses.has(terminal.parent)) nested.add(terminal.address);
  }
  return nested;
}

function terminalAlertKind(terminal, nested) {
  if (!terminal || typeof terminal.address !== 'string') return null;
  if (terminal.status === 'blocked' || terminal.status === 'error') return 'needs_you';
  if (terminal.status === 'done' && !nested.has(terminal.address)) return 'finished';
  return null;
}

export function buildAlerts(state, callouts = [], { now = Date.now() } = {}) {
  const terminals = Array.isArray(state?.terminals) ? state.terminals : [];
  const spacesById = new Map(
    (Array.isArray(state?.spaces) ? state.spaces : [])
      .filter((space) => space && space.id !== undefined)
      .map((space) => [space.id, space]),
  );
  const nested = helperAddresses(terminals);
  const alerts = [];

  for (const terminal of terminals) {
    const kind = terminalAlertKind(terminal, nested);
    if (!kind) continue;
    const since = terminal.since;
    if (!Number.isFinite(since) || now - since < ALERT_DELAY_MS) continue;
    alerts.push({
      id: `t:${terminal.address}:${terminal.startedAt}:${kind}:${since}`,
      kind,
      terminal: terminal.address,
      callout: null,
      name: terminalName(terminal, spacesById),
      title: null,
      since,
    });
  }

  const byAddress = new Map(
    terminals.filter((terminal) => terminal && typeof terminal.address === 'string')
      .map((terminal) => [terminal.address, terminal]),
  );
  const pending = Array.isArray(callouts) ? callouts : [];
  for (const callout of pending) {
    if (!callout || typeof callout !== 'object') continue;
    const kind = callout.kind;
    if (kind !== 'decision' && kind !== 'note') continue;
    if (kind === 'decision' ? callout.closed_at != null : callout.read_at != null) continue;
    if (!Number.isFinite(callout.created_at)) continue;
    alerts.push({
      id: `c:${callout.id}`,
      kind,
      terminal: null,
      callout: callout.id,
      name: byAddress.has(callout.agent)
        ? terminalName(byAddress.get(callout.agent), spacesById)
        : callout.agent,
      title: callout.title,
      since: callout.created_at,
    });
  }

  alerts.sort(
    (a, b) => a.since - b.since || String(a.id).localeCompare(String(b.id)),
  );
  return alerts;
}

function nextTerminalDue(state, now) {
  const terminals = Array.isArray(state?.terminals) ? state.terminals : [];
  const nested = helperAddresses(terminals);
  let due = null;
  for (const terminal of terminals) {
    if (!terminalAlertKind(terminal, nested)) continue;
    if (!Number.isFinite(terminal.since)) continue;
    const at = terminal.since + ALERT_DELAY_MS;
    if (at > now && (due === null || at < due)) due = at;
  }
  return due;
}

export function createAlertsWatcher({
  store = null,
  kanban = null,
  pusher = null,
  environment = null,
  now = Date.now,
  setTimer = globalThis.setTimeout,
  clearTimer = globalThis.clearTimeout,
} = {}) {
  const environmentId = environment?.id ?? store?.getEnvironment?.().id ?? null;
  let state = null;
  let callouts = [];
  let lastIds = new Set();
  let started = false;
  let closed = false;
  let dueTimer = null;
  let fetchingCallouts = false;
  let fetchAgain = false;
  const schedules = new Map();

  function evaluate() {
    if (closed) return;
    const at = now();
    const alerts = buildAlerts(state, callouts, { now: at });
    const nextIds = new Set(alerts.map((alert) => alert.id));
    const previous = lastIds;
    lastIds = nextIds;
    scheduleDue(at);
    notifyChanged(previous, nextIds);
  }

  function scheduleDue(at) {
    if (dueTimer !== null) {
      clearTimer(dueTimer);
      dueTimer = null;
    }
    const due = nextTerminalDue(state, at);
    if (due === null) return;
    dueTimer = setTimer(() => {
      dueTimer = null;
      evaluate();
    }, Math.max(0, due - at));
    dueTimer?.unref?.();
  }

  function notifyChanged(previous, next) {
    let added = false;
    let removed = false;
    for (const id of next) {
      if (!previous.has(id)) {
        added = true;
        break;
      }
    }
    if (!added) {
      for (const id of previous) {
        if (!next.has(id)) {
          removed = true;
          break;
        }
      }
    }
    if (!added && !removed) return;
    if (!pusher?.available) return;
    const devices = store?.listDevices?.() ?? [];
    for (const device of devices) {
      if (typeof device?.pushToken !== 'string' || !device.pushToken) continue;
      queuePush(device.id, added);
    }
  }

  function queuePush(deviceId, high) {
    let entry = schedules.get(deviceId);
    if (!entry) {
      entry = { lastSentAt: null, pending: false, high: false, timer: null };
      schedules.set(deviceId, entry);
    }
    entry.pending = true;
    entry.high = entry.high || high;
    if (entry.timer !== null) return;
    const at = now();
    const wait = entry.lastSentAt === null ? 0 : entry.lastSentAt + PUSH_INTERVAL_MS - at;
    if (wait <= 0) {
      flushPush(deviceId);
      return;
    }
    entry.timer = setTimer(() => {
      entry.timer = null;
      flushPush(deviceId);
    }, wait);
    entry.timer?.unref?.();
  }

  function flushPush(deviceId) {
    const entry = schedules.get(deviceId);
    if (!entry || !entry.pending || closed) return;
    const device = (store?.listDevices?.() ?? []).find((item) => item.id === deviceId);
    if (!device || typeof device.pushToken !== 'string' || !device.pushToken) {
      entry.pending = false;
      entry.high = false;
      return;
    }
    if (!pusher?.available) {
      entry.pending = false;
      entry.high = false;
      return;
    }
    const high = entry.high;
    entry.pending = false;
    entry.high = false;
    entry.lastSentAt = now();
    const token = device.pushToken;
    let outcome;
    try {
      outcome = pusher.send(token, { environment: environmentId, high });
    } catch {
      outcome = Promise.resolve('failed');
    }
    Promise.resolve(outcome)
      .then((result) => {
        if (result !== 'dropped' || closed) return;
        const current = (store?.listDevices?.() ?? []).find((item) => item.id === deviceId);
        if (current && current.pushToken === token) store?.setPushToken?.(deviceId, '');
      })
      .catch(() => {});
  }

  async function loadCallouts() {
    if (closed) return;
    if (fetchingCallouts) {
      fetchAgain = true;
      return;
    }
    if (!kanban || typeof kanban.request !== 'function') {
      if (callouts.length) {
        callouts = [];
        evaluate();
      }
      return;
    }
    fetchingCallouts = true;
    try {
      const result = await kanban.request({ method: 'GET', path: '/callouts?pending=1' });
      if (closed) return;
      callouts =
        result?.status === 200 && Array.isArray(result.body?.callouts)
          ? result.body.callouts
          : [];
    } catch {
      if (closed) return;
      callouts = [];
    } finally {
      fetchingCallouts = false;
      if (!closed) evaluate();
      if (fetchAgain && !closed) {
        fetchAgain = false;
        loadCallouts();
      }
    }
  }

  return {
    start() {
      if (started || closed) return;
      started = true;
      evaluate();
      loadCallouts();
    },
    stop() {
      if (closed) return;
      closed = true;
      if (dueTimer !== null) {
        clearTimer(dueTimer);
        dueTimer = null;
      }
      for (const entry of schedules.values()) {
        if (entry.timer !== null) clearTimer(entry.timer);
        entry.timer = null;
      }
      schedules.clear();
    },
    setState(nextState) {
      state = nextState;
      if (started) evaluate();
    },
    kanbanChanged() {
      if (started && !closed) loadCallouts();
    },
    getAlerts() {
      return buildAlerts(state, callouts, { now: now() });
    },
  };
}

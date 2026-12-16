// Pairing view logic without drawing: QR runs, code groups, countdown text,
// paired dates, error words, and which state to show.

export const QR_SIZE = 300;
export const QR_BORDER = 4;

export const ERROR_TEXTS = {
  bridge: "The phone bridge isn't running on this computer. Run ./install.sh to set it up.",
  node: "Node isn't installed, or this app can't find it. Mission Control needs Node 24.",
  tailscale: "Tailscale isn't running or isn't logged in on this computer.",
  magicdns: "Tailscale has no MagicDNS name for this computer. Turn on MagicDNS in the Tailscale admin console.",
  generic: "Couldn't make a pairing code.",
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const pad2 = (n) => String(n).padStart(2, "0");

export function codeGroups(code) {
  const text = String(code ?? "");
  return [text.slice(0, 5), text.slice(5, 10)];
}

export function formatCountdown(expiresAt, now) {
  const ms = Math.max(0, Number(expiresAt) - Number(now));
  const total = Math.ceil(ms / 1000);
  return `${Math.floor(total / 60)}:${pad2(total % 60)}`;
}

export function countdownText(expiresAt, now) {
  return `Works once. Runs out in ${formatCountdown(expiresAt, now)}.`;
}

export function qrRuns(rows, target = QR_SIZE, border = QR_BORDER) {
  const list = Array.isArray(rows) ? rows : [];
  const n = list.length;
  const modules = n + border * 2;
  const module = Math.max(1, Math.floor(target / modules));
  const side = module * modules;
  const runs = [];
  for (let r = 0; r < n; r++) {
    const row = list[r];
    let c = 0;
    while (c < n) {
      if (row[c] !== "1") {
        c++;
        continue;
      }
      let end = c + 1;
      while (end < n && row[end] === "1") end++;
      runs.push({
        x: (border + c) * module,
        y: (border + r) * module,
        w: (end - c) * module,
        h: module,
      });
      c = end;
    }
  }
  return { side, module, runs };
}

export function isBridgeHealth(data) {
  return data?.name === "mc-bridge";
}

export function classifyPairError(stderr) {
  const text = String(stderr ?? "");
  if (/MagicDNS/i.test(text)) return "magicdns";
  if (/Tailscale/i.test(text)) return "tailscale";
  return "generic";
}

export function errorText(kind) {
  return ERROR_TEXTS[kind] ?? ERROR_TEXTS.generic;
}

export function newPairedDevice(devices, knownIds, pairing) {
  if (pairing !== null) return null;
  const fresh = (devices ?? []).filter((d) => d && d.id && !knownIds?.has(d.id));
  return fresh.length ? fresh[fresh.length - 1] : null;
}

export function pairedDateText(createdAt, now = Date.now()) {
  const at = new Date(createdAt);
  const today = new Date(now);
  const time = `${pad2(at.getHours())}:${pad2(at.getMinutes())}`;
  const day = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((day(today) - day(at)) / 86400000);
  if (days === 0) return `Paired today at ${time}`;
  if (days === 1) return `Paired yesterday at ${time}`;
  const date = `${MONTHS[at.getMonth()]} ${at.getDate()}`;
  if (at.getFullYear() === today.getFullYear()) return `Paired ${date} at ${time}`;
  return `Paired ${date}, ${at.getFullYear()}`;
}

export function viewState({ phase, error, pairing, expiresAt, pairedName, now, missingPolls = 0 }) {
  if (phase === "error") return { kind: "error", message: error || ERROR_TEXTS.generic };
  if (phase === "paired") return { kind: "paired", name: pairedName || "Phone" };
  if (phase === "loading") return { kind: "loading" };
  if (pairing && pairing.locked) {
    return { kind: "stopped", reason: "locked", message: "This code was tried too many times." };
  }
  if (typeof expiresAt === "number" && Number(now) >= expiresAt) {
    return { kind: "stopped", reason: "expired", message: "This code has run out." };
  }
  if (pairing === null && missingPolls >= 2) {
    return { kind: "stopped", reason: "gone", message: "This code no longer works." };
  }
  return { kind: "code" };
}

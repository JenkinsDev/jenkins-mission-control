import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export function defaultUsagePath() {
  return path.join(os.homedir(), '.local', 'state', 'herdr', 'usage.json');
}

function signature(file) {
  try {
    const stat = fs.statSync(file);
    return `${stat.dev}:${stat.ino}:${stat.size}:${stat.mtimeMs}`;
  } catch {
    return null;
  }
}

export function createUsage({
  path: file = defaultUsagePath(),
  intervalMs = 100,
  onChange = () => {},
} = {}) {
  let closed = false;
  let last = signature(file);
  let timer = null;

  function check() {
    if (closed) return;
    const next = signature(file);
    if (next === last) return;
    last = next;
    onChange();
  }

  function start() {
    if (timer || closed) return;
    last = signature(file);
    timer = setInterval(check, intervalMs);
    timer.unref?.();
  }

  function stop() {
    closed = true;
    if (timer) clearInterval(timer);
    timer = null;
  }

  return {
    path: file,
    start,
    stop,
    get() {
      try {
        const raw = fs.readFileSync(file, 'utf8');
        return JSON.parse(raw);
      } catch {
        return null;
      }
    },
  };
}

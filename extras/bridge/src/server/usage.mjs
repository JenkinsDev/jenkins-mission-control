import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const defaultCollector = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../herdr-usage/collect.mjs',
);

function defaultRun(collector) {
  return new Promise((resolve, reject) => {
    let child;
    try {
      child = spawn(process.execPath, [collector], {
        cwd: path.dirname(collector),
        stdio: 'ignore',
        timeout: 90000,
      });
    } catch {
      resolve();
      return;
    }
    let settled = false;
    const finish = (error) => {
      if (settled) return;
      settled = true;
      if (error) reject(error);
      else resolve();
    };
    child.once('error', finish);
    child.once('exit', (code, signal) => {
      finish(code === 0 ? null : new Error(signal ? `stopped by ${signal}` : `exit code ${code}`));
    });
  });
}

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
  collector = defaultCollector,
  maxAgeMs = 60000,
  now = Date.now,
  run = defaultRun,
  log = () => {},
} = {}) {
  let closed = false;
  let last = signature(file);
  let timer = null;
  let inFlight = false;
  let lastFinishedAt = 0;
  let missingLogged = false;

  function refresh() {
    if (inFlight) return;
    if (!fs.existsSync(collector)) {
      if (!missingLogged) {
        missingLogged = true;
        log(`usage collector not found at ${collector}`);
      }
      return;
    }
    let mtimeMs = 0;
    try {
      mtimeMs = fs.statSync(file).mtimeMs;
    } catch {
      // No file yet.
    }
    const age = now() - Math.max(mtimeMs, lastFinishedAt);
    if (age <= maxAgeMs) return;
    inFlight = true;
    let result;
    try {
      result = Promise.resolve(run(collector));
    } catch (err) {
      result = Promise.reject(err);
    }
    result.then(
      () => {
        inFlight = false;
        lastFinishedAt = now();
      },
      (err) => {
        inFlight = false;
        lastFinishedAt = now();
        log(`usage collector failed: ${err?.message ?? err}`);
      },
    );
  }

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
      let value = null;
      try {
        const raw = fs.readFileSync(file, 'utf8');
        value = JSON.parse(raw);
      } catch {
        value = null;
      }
      try {
        refresh();
      } catch {
        // Refresh must never break usage.get.
      }
      return value;
    },
  };
}

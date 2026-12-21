import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

export function defaultEnvironmentName(hostname = os.hostname()) {
  return hostname.replace(/\.local$/i, '');
}

export function resolveStateDir(env = process.env) {
  const raw = env.MC_BRIDGE_STATE;
  if (!raw) {
    return path.join(os.homedir(), '.local', 'state', 'mission-control', 'bridge');
  }
  if (raw === '~') return os.homedir();
  if (raw.startsWith('~/')) return path.join(os.homedir(), raw.slice(2));
  return path.resolve(raw);
}

function ensureStateDir(dir) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  fs.chmodSync(dir, 0o700);
}

function writeJson(file, value) {
  ensureStateDir(path.dirname(file));
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
  fs.chmodSync(tmp, 0o600);
  fs.renameSync(tmp, file);
  fs.chmodSync(file, 0o600);
}

function readJson(file) {
  let raw;
  try {
    raw = fs.readFileSync(file, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw err;
  }
  try {
    return JSON.parse(raw);
  } catch {
    throw new Error(`${path.basename(file)} is not valid JSON.`);
  }
}

export function openStore({ dir = resolveStateDir() } = {}) {
  ensureStateDir(dir);
  const environmentPath = path.join(dir, 'environment.json');
  const devicesPath = path.join(dir, 'devices.json');
  const pairingPath = path.join(dir, 'pairing.json');

  let environment = readJson(environmentPath);
  if (!environment) {
    environment = { id: crypto.randomUUID(), name: defaultEnvironmentName() };
    writeJson(environmentPath, environment);
  } else {
    fs.chmodSync(environmentPath, 0o600);
  }
  if (
    typeof environment !== 'object' ||
    typeof environment.id !== 'string' ||
    typeof environment.name !== 'string'
  ) {
    throw new Error('environment.json must contain {id, name}.');
  }

  function listDevices() {
    const parsed = readJson(devicesPath);
    if (!parsed) return [];
    const devices = parsed.devices;
    if (!Array.isArray(devices)) throw new Error('devices.json is not a device list.');
    return devices;
  }

  const deviceWatchers = new Set();
  let devicesSignature = null;
  let devicesTimer = null;

  function signature() {
    try {
      const stat = fs.statSync(devicesPath);
      return `${stat.dev}:${stat.ino}:${stat.size}:${stat.mtimeMs}`;
    } catch {
      return null;
    }
  }

  function notifyDevices() {
    let ids = [];
    try {
      ids = listDevices().map((device) => device.id);
    } catch {
      ids = [];
    }
    for (const fn of [...deviceWatchers]) {
      try {
        fn(ids);
      } catch {
        // A watcher failure must not break the store.
      }
    }
  }

  function devicesChanged() {
    if (deviceWatchers.size === 0) return;
    const next = signature();
    if (next === devicesSignature) return;
    devicesSignature = next;
    notifyDevices();
  }

  function watchDevices(fn, { intervalMs = 100 } = {}) {
    deviceWatchers.add(fn);
    if (!devicesTimer) {
      devicesSignature = signature();
      devicesTimer = setInterval(devicesChanged, intervalMs);
      devicesTimer.unref?.();
    }
    return () => {
      deviceWatchers.delete(fn);
      if (deviceWatchers.size === 0 && devicesTimer) {
        clearInterval(devicesTimer);
        devicesTimer = null;
      }
    };
  }

  return {
    dir,
    getEnvironment() {
      return { id: environment.id, name: environment.name };
    },
    listDevices() {
      return listDevices().map((device) => ({ ...device }));
    },
    addDevice({ name, tokenHash, now = Date.now() }) {
      const devices = listDevices();
      const device = {
        id: crypto.randomUUID(),
        name,
        tokenHash,
        createdAt: now,
      };
      devices.push(device);
      writeJson(devicesPath, { devices });
      if (deviceWatchers.size > 0) {
        devicesSignature = signature();
        notifyDevices();
      }
      return { ...device };
    },
    setPushToken(id, token) {
      const devices = listDevices();
      const device = devices.find((entry) => entry.id === id);
      if (!device) return false;
      if (token === '') {
        if (!('pushToken' in device)) return true;
        delete device.pushToken;
      } else {
        if (device.pushToken === token) return true;
        device.pushToken = token;
      }
      writeJson(devicesPath, { devices });
      if (deviceWatchers.size > 0) devicesSignature = signature();
      return true;
    },
    removeDevice(id) {
      const devices = listDevices();
      const next = devices.filter((device) => device.id !== id);
      if (next.length === devices.length) return false;
      writeJson(devicesPath, { devices: next });
      if (deviceWatchers.size > 0) {
        devicesSignature = signature();
        notifyDevices();
      }
      return true;
    },
    watchDevices,
    readPairing() {
      return readJson(pairingPath);
    },
    writePairing(pairing) {
      writeJson(pairingPath, pairing);
    },
    deletePairing() {
      try {
        fs.unlinkSync(pairingPath);
      } catch (err) {
        if (err.code !== 'ENOENT') throw err;
      }
    },
  };
}

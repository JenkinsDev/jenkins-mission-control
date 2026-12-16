import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { defaultEnvironmentName, openStore } from '../src/server/store.mjs';
import { addDevice, consumePairing, hashPairingCode, PAIRING_TTL_MS } from '../src/server/auth.mjs';

const bridgePath = fileURLToPath(new URL('../bridge.mjs', import.meta.url));

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'mc-bridge-cli-'));
}

function run(args, env) {
  return spawnSync(process.execPath, [bridgePath, ...args], {
    encoding: 'utf8',
    env: { ...process.env, ...env },
  });
}

test('dev serve with --tailscale is refused before starting', () => {
  const dir = tempDir();
  try {
    const result = run(['serve', '--tailscale'], {
      MC_BRIDGE_STATE: dir,
      MC_BRIDGE_DEV: '1',
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /cannot be used together with --tailscale/);
    assert.equal(fs.existsSync(path.join(dir, 'environment.json')), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('dev pair prints a QR code and link and stores only the hash', () => {
  const dir = tempDir();
  try {
    const result = run(['pair'], { MC_BRIDGE_STATE: dir, MC_BRIDGE_DEV: '1' });
    assert.equal(result.status, 0, result.stderr);
    const linkLine = result.stdout
      .split('\n')
      .map((line) => line.trim())
      .find((line) => line.startsWith('missioncontrol://pair?'));
    assert.ok(linkLine, 'link was printed');
    const parsed = new URL(linkLine);
    const url = parsed.searchParams.get('url');
    const code = parsed.searchParams.get('code');
    const name = parsed.searchParams.get('name');
    assert.equal(url, 'https://localhost:4318');
    assert.ok(code.length >= 8);
    assert.equal(name, defaultEnvironmentName());
    assert.ok(result.stdout.includes('\x1b[') || result.stdout.length > 500, 'QR was printed');

    const pairingPath = path.join(dir, 'pairing.json');
    assert.equal(fs.statSync(pairingPath).mode & 0o777, 0o600);
    const raw = fs.readFileSync(pairingPath, 'utf8');
    assert.ok(!raw.includes(code));
    const pairing = JSON.parse(raw);
    assert.equal(pairing.codeHash, hashPairingCode(code));
    assert.equal(pairing.tries, 0);
    assert.equal(pairing.expiresAt - pairing.createdAt, PAIRING_TTL_MS);
    assert.ok(Number.isFinite(pairing.createdAt));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('devices lists paired devices and revoke removes one', () => {
  const dir = tempDir();
  try {
    const store = openStore({ dir });
    const { token, device } = addDevice(store, { name: 'Pixel 9', now: 1700000000000 });
    const listed = run(['devices'], { MC_BRIDGE_STATE: dir });
    assert.equal(listed.status, 0, listed.stderr);
    assert.match(listed.stdout, new RegExp(device.id));
    assert.match(listed.stdout, /Pixel 9/);
    assert.ok(!listed.stdout.includes(token));
    assert.ok(!listed.stdout.includes(device.tokenHash));

    const revoked = run(['revoke', device.id], { MC_BRIDGE_STATE: dir });
    assert.equal(revoked.status, 0, revoked.stderr);
    assert.deepEqual(store.listDevices(), []);

    const unknown = run(['revoke', 'not-a-device'], { MC_BRIDGE_STATE: dir });
    assert.equal(unknown.status, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('pair --json gives a new random code each time, and --cancel ends it', () => {
  const dir = tempDir();
  const env = { MC_BRIDGE_STATE: dir, MC_BRIDGE_DEV: '1' };
  try {
    const first = JSON.parse(run(['pair', '--json'], env).stdout);
    const second = JSON.parse(run(['pair', '--json'], env).stdout);
    assert.match(first.code, /^[A-HJ-NP-Z2-9]{10}$/);
    assert.notEqual(first.code, second.code);
    assert.equal(new URL(second.link).searchParams.get('code'), second.code);
    assert.ok(second.qr.length >= 21);
    assert.ok(second.qr.every((row) => row.length === second.qr.length && /^[01]+$/.test(row)));

    const store = openStore({ dir });
    assert.equal(consumePairing(store, first.code).ok, false, 'the old code is dead');
    const open = JSON.parse(run(['devices', '--json'], env).stdout);
    assert.deepEqual(open, { devices: [], pairing: { expiresAt: second.expiresAt, locked: false } });

    assert.equal(run(['pair', '--cancel'], env).status, 0);
    assert.equal(consumePairing(store, second.code).reason, 'missing');
    assert.equal(JSON.parse(run(['devices', '--json'], env).stdout).pairing, null);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('devices --json never shows tokens or their hashes', () => {
  const dir = tempDir();
  try {
    const { token, device } = addDevice(openStore({ dir }), { name: 'Pixel 9', now: 1700000000000 });
    const { stdout } = run(['devices', '--json'], { MC_BRIDGE_STATE: dir });
    assert.deepEqual(JSON.parse(stdout).devices, [
      { id: device.id, name: 'Pixel 9', createdAt: device.createdAt },
    ]);
    assert.ok(!stdout.includes(token) && !stdout.includes(device.tokenHash));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('commands work when the clone is reached through a link', () => {
  const dir = tempDir();
  try {
    const link = path.join(dir, 'clone');
    fs.symlinkSync(path.dirname(bridgePath), link);
    const result = spawnSync(process.execPath, [path.join(link, 'bridge.mjs'), 'devices'], {
      encoding: 'utf8',
      env: { ...process.env, MC_BRIDGE_STATE: path.join(dir, 'state') },
    });
    assert.equal(result.stdout.trim(), 'No paired devices.');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

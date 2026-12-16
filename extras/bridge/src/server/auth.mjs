import crypto from 'node:crypto';

export const PAIRING_TTL_MS = 10 * 60 * 1000;
export const PAIRING_MAX_TRIES = 5;
const PAIRING_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function sha256Hex(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function normalizePairingCode(code) {
  return String(code).trim().toUpperCase().replace(/\s+/g, '');
}

export function hashPairingCode(code) {
  return sha256Hex(normalizePairingCode(code));
}

export function newToken() {
  return crypto.randomBytes(32).toString('base64url');
}

export function hashToken(token) {
  return sha256Hex(token);
}

export function generatePairingCode(length = 10) {
  const bytes = crypto.randomBytes(length);
  let code = '';
  for (let i = 0; i < length; i += 1) {
    code += PAIRING_ALPHABET[bytes[i] % PAIRING_ALPHABET.length];
  }
  return code;
}

export function createPairing(
  store,
  {
    now = Date.now(),
    ttlMs = PAIRING_TTL_MS,
    code = generatePairingCode(),
  } = {},
) {
  const normalized = normalizePairingCode(code);
  const pairing = {
    codeHash: hashPairingCode(normalized),
    createdAt: now,
    expiresAt: now + ttlMs,
    tries: 0,
  };
  store.writePairing(pairing);
  return { code: normalized, expiresAt: pairing.expiresAt };
}

export function consumePairing(
  store,
  code,
  { now = Date.now(), maxTries = PAIRING_MAX_TRIES } = {},
) {
  const pairing = store.readPairing();
  if (!pairing) return { ok: false, reason: 'missing' };
  const tries = Number(pairing.tries) || 0;
  if (tries >= maxTries) return { ok: false, reason: 'locked' };
  if (!(now < Number(pairing.expiresAt))) {
    store.deletePairing();
    return { ok: false, reason: 'expired' };
  }
  if (typeof code !== 'string' || code.trim().length === 0) {
    return { ok: false, reason: 'invalid' };
  }
  const given = Buffer.from(hashPairingCode(code), 'hex');
  const expected = Buffer.from(String(pairing.codeHash), 'hex');
  const same =
    given.length === expected.length && crypto.timingSafeEqual(given, expected);
  if (!same) {
    const nextTries = tries + 1;
    store.writePairing({ ...pairing, tries: nextTries });
    return {
      ok: false,
      reason: nextTries >= maxTries ? 'locked' : 'invalid',
    };
  }
  store.deletePairing();
  return { ok: true };
}

export function addDevice(store, { name, now = Date.now() } = {}) {
  const token = newToken();
  const device = store.addDevice({
    name,
    tokenHash: hashToken(token),
    now,
  });
  return { token, device };
}

export function matchToken(store, token) {
  if (typeof token !== 'string' || token.length === 0) return null;
  const given = Buffer.from(hashToken(token), 'hex');
  let matched = null;
  for (const device of store.listDevices()) {
    if (typeof device.tokenHash !== 'string') continue;
    const expected = Buffer.from(device.tokenHash, 'hex');
    if (given.length === expected.length && crypto.timingSafeEqual(given, expected)) {
      matched = device;
    }
  }
  return matched;
}

export function parseBearer(header) {
  if (typeof header !== 'string') return null;
  const match = /^Bearer\s+(\S+)\s*$/i.exec(header);
  return match ? match[1] : null;
}

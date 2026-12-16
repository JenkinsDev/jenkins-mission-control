const CODE_LENGTH = 10;
const GROUP = 5;

export function normalizePairingCode(value: string): string {
  return value.replace(/[^a-z0-9]/gi, '').toUpperCase().slice(0, CODE_LENGTH);
}

export function formatPairingCode(value: string): string {
  const clean = normalizePairingCode(value);
  if (clean.length <= GROUP) return clean;
  return `${clean.slice(0, GROUP)} ${clean.slice(GROUP)}`;
}

export function pairingCodeForRequest(value: string): string {
  return normalizePairingCode(value);
}

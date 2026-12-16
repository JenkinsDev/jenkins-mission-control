import { PairError } from '../../core/index.ts';

const MESSAGES = {
  invalid:
    'That link, address or code is not valid. In Mission Control on the computer, click Phone in the title bar for a new code, or type the address and code shown there.',
  wrong_code:
    'That pairing code is wrong. Check the code shown in Mission Control on the computer and try again.',
  code_expired:
    'That code has expired. In Mission Control on the computer, click Phone in the title bar for a new code, then try again.',
  code_locked:
    'That code was tried too many times. In Mission Control on the computer, click Phone in the title bar for a new code.',
  unreachable:
    'Cannot reach the machine. Check that Tailscale is on for this phone and the machine, and that the address is right, then try again.',
  server:
    'The machine had a problem while pairing. Check that its bridge is running, then try again.',
} satisfies Record<string, string>;

export function pairErrorMessage(error: unknown): string {
  if (error instanceof PairError) {
    return MESSAGES[error.code] ?? MESSAGES.server;
  }
  return 'Pairing did not finish. Check the machine and try again.';
}

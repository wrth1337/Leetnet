// The one way to check a password that somebody typed: counted, limited and in turn.
import 'server-only';
import { failedAddressLimit, failedLoginLimit } from '@/domain/rate-limit';
import { releaseSlot, resetSlots, takeSlots } from '../rate-limiter';
import { verifyPassword } from './password';
import { withPasswordTurn } from './password-gate';

// `accountKey` names the account whose password is guessed, `address` where the guess comes from.
export async function checkPassword({ address, accountKey, password, storedHash }: {
  address: string; accountKey: string; password: string; storedHash: string;
}): Promise<'valid' | 'invalid' | 'throttled' | 'busy'> {
  // Per account and address, so that nobody locks another out from a different device.
  const account = `login:${address}:${accountKey}`;
  const everyAccount = `login-address:${address}`;
  // Counted before the password is checked, so parallel attempts cannot get past the limit.
  if (!takeSlots([[account, failedLoginLimit], [everyAccount, failedAddressLimit]])) return 'throttled';
  const valid = await withPasswordTurn(address, () => verifyPassword(password, storedHash));
  if (valid === false) return 'invalid';
  // Only failures count: neither a right password nor an attempt that never ran.
  releaseSlot(everyAccount);
  if (valid === 'busy') {
    releaseSlot(account);
    return 'busy';
  }
  resetSlots(account);
  return 'valid';
}

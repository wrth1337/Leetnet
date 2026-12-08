import 'server-only';
import { canChangeSeat, normalizeSeat } from '@/domain/seat';
import { getDatabasePool } from '../database';

export async function readSeat(accountId: string): Promise<string | null> {
  const { rows: [account] } = await getDatabasePool().query<{ seat: string | null }>(
    'SELECT seat FROM accounts WHERE id = $1', [accountId],
  );
  return account?.seat ?? null;
}

// The one way to set a seat, for "Mein Konto" and for the participant administration.
export async function changeSeat(
  actor: Parameters<typeof canChangeSeat>[0],
  accountId: string,
  seatInput: unknown,
): Promise<'forbidden' | 'invalid' | 'not-found' | { seat: string | null }> {
  if (!canChangeSeat(actor, accountId)) return 'forbidden';
  const input = normalizeSeat(seatInput);
  if (input === null) return 'invalid';
  const { rowCount } = await getDatabasePool().query(
    'UPDATE accounts SET seat = $2 WHERE id = $1', [accountId, input.seat],
  );
  return rowCount === 1 ? input : 'not-found';
}

import 'server-only';
import { canChangeSeat, normalizeSeat } from '@/domain/seat';
import { recordAdminEvent } from '../admin-events';
import { getDatabasePool, inTransaction } from '../database';

export async function readSeat(accountId: string): Promise<string | null> {
  const { rows: [account] } = await getDatabasePool().query<{ seat: string | null }>(
    'SELECT seat FROM accounts WHERE id = $1', [accountId],
  );
  return account?.seat ?? null;
}

// The one way to set a seat, for "My account" and for the participant administration.
export async function changeSeat(
  actor: Parameters<typeof canChangeSeat>[0] & { id: string | number },
  accountId: string,
  seatInput: unknown,
): Promise<'forbidden' | 'invalid' | 'not-found' | { seat: string | null }> {
  if (!canChangeSeat(actor, accountId)) return 'forbidden';
  const input = normalizeSeat(seatInput);
  if (input === null) return 'invalid';
  return inTransaction(async (client) => {
    const { rows: [account] } = await client.query<{ nickname: string; seat: string | null }>(
      'SELECT nickname, seat FROM accounts WHERE id = $1 FOR NO KEY UPDATE', [accountId],
    );
    if (!account) return 'not-found';
    if (account.seat === input.seat) return input;
    await client.query('UPDATE accounts SET seat = $2 WHERE id = $1', [accountId, input.seat]);
    // Everyone sets their own seat; only setting that of someone else is administration.
    if (String(actor.id) !== accountId) {
      await recordAdminEvent(client, actor, { action: 'account.seat-changed', target: { id: accountId, name: account.nickname } });
    }
    return input;
  });
}

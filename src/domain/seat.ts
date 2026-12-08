// Where an account sits: optional free text such as "B12" or "Tisch 3/4". Several accounts may name the same seat.
import { adminDashboardAction, canPerformGlobalAction } from './permissions';
import { characterCount } from './text';

export const maximumSeatLength = 20;

// What is stored for the entered text; an empty entry removes the seat. null: the entry is not acceptable.
export function normalizeSeat(input: unknown): { seat: string | null } | null {
  if (typeof input !== 'string') return null;
  const seat = input.trim();
  // One line of text: no line breaks, tabs or other control characters.
  if (/\p{Cc}/u.test(seat) || characterCount(seat) > maximumSeatLength) return null;
  return { seat: seat || null };
}

// Everyone sets their own seat; admins set the seat of any account.
export function canChangeSeat(
  actor: Parameters<typeof canPerformGlobalAction>[0] & { id: string }, accountId: string,
): boolean {
  return actor.id === accountId || canPerformGlobalAction(actor, adminDashboardAction);
}

const seatKey = (seat: string) => seat.toLocaleLowerCase('de');

// The accounts that share their seat with another one, whatever the letter case. A disabled account does not
// occupy its seat any more.
export function accountsWithSharedSeat(
  accounts: readonly { id: string; seat: string | null; status: 'active' | 'disabled' }[],
): Set<string> {
  const bySeat = new Map<string, string[]>();
  for (const { id, seat, status } of accounts) {
    if (seat === null || status !== 'active') continue;
    bySeat.set(seatKey(seat), [...bySeat.get(seatKey(seat)) ?? [], id]);
  }
  return new Set([...bySeat.values()].filter((ids) => ids.length > 1).flat());
}

export type MemberSortKey = 'nickname' | 'name' | 'member';
export type MemberSort = { key: MemberSortKey; direction: 'asc' | 'desc' };
type Sortable = { nickname: string; firstName: string; lastName: string };

const collator = new Intl.Collator('de', { sensitivity: 'base', numeric: true });

// Sorts a copy by nickname, by "last first" name or by membership (members first when ascending).
// Ties fall back to the nickname, so the order is stable while a person is added or removed.
export function sortParticipants<T extends Sortable>(
  participants: readonly T[],
  { key, direction }: MemberSort,
  isMember: (participant: T) => boolean,
): T[] {
  const compare = (a: T, b: T) => {
    if (key === 'name') {
      return collator.compare(a.lastName, b.lastName) || collator.compare(a.firstName, b.firstName);
    }
    if (key === 'member') return Number(isMember(b)) - Number(isMember(a));
    return collator.compare(a.nickname, b.nickname);
  };
  const sign = direction === 'asc' ? 1 : -1;
  return [...participants].sort((a, b) => sign * compare(a, b) || collator.compare(a.nickname, b.nickname));
}

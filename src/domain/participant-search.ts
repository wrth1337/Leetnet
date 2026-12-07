export type SearchableParticipant = {
  nickname: string; firstName: string; lastName: string; status: 'active' | 'disabled'; groupIds?: readonly string[];
};
export type StatusFilter = 'all' | 'active' | 'disabled';

const fold = (text: string) => text.toLocaleLowerCase('de');

// Matches the query against nickname, first name, last name and "first last"; the status filter is exact and
// `groupId` (null for all) keeps the members of that group. All conditions must hold.
export function filterParticipants<T extends SearchableParticipant>(
  participants: readonly T[],
  { query, status, groupId = null }: { query: string; status: StatusFilter; groupId?: string | null },
): T[] {
  return participants.filter((participant) =>
    (status === 'all' || participant.status === status)
    && (groupId === null || (participant.groupIds ?? []).includes(groupId))
    && matchesName(participant, query));
}

// Case-insensitive substring of nickname, first name, last name or "first last"; an empty query matches everyone.
export function matchesName(
  { nickname, firstName, lastName }: { nickname: string; firstName: string; lastName: string }, query: string,
): boolean {
  const needle = fold(query.trim());
  return needle === '' || [nickname, firstName, lastName, `${firstName} ${lastName}`]
    .some((field) => fold(field).includes(needle));
}

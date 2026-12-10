'use client';

import type { TournamentDetail } from '@/domain/tournaments';
import { PersonLink } from '@/ui/components/person-link';

// A single player links to their profile; a team name is text.
export function CompetitorName({ tournament, entryId }: { tournament: TournamentDetail; entryId: string }) {
  const competitor = tournament.competitors.find((entry) => entry.entryId === entryId);
  const player = tournament.entryKind === 'solo' ? competitor?.members[0] : undefined;
  return player ? <PersonLink id={player.accountId}>{player.nickname}</PersonLink> : competitor?.name ?? '';
}

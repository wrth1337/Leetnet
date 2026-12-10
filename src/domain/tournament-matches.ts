// Numbers, names, round names and times of the matches, shared by the tree, the tables, the detail of a match and the
// games on the home page.
import {
  groupKnockoutSlots, groupName, knockoutSize, matchdayKey, qualifierLabel,
} from './tournament-groups';
import {
  inPlayOrder, isDecided, loserSlot, roundCount, roundKey, roundKeyLabel, winnerSlot, type Side,
} from './tournament-knockout';
import type { TournamentDetail, TournamentMatch } from './tournaments';

type Described = Pick<TournamentDetail,
  'format' | 'groupCount' | 'advancing' | 'knockoutStartedAt' | 'startsAt' | 'roundTimes' | 'competitors' | 'matches'>;

export function describeMatches(tournament: Described, matches: readonly TournamentMatch[], entryCount: number) {
  const total = roundCount(knockoutSize(tournament, entryCount));
  const ordered = inPlayOrder(matches);
  // Numbered through the whole tournament, whichever part is shown. A tree that does not exist yet follows the
  // matches that do.
  const all = inPlayOrder(tournament.matches);
  const numberOf = (match: TournamentMatch) => {
    const index = all.findIndex((entry) => entry.id === match.id);
    return index >= 0 ? index + 1 : all.length + ordered.indexOf(match) + 1;
  };
  const withThirdPlace = matches.some((match) => match.thirdPlace);
  const competitorOf = (entryId: string | null) =>
    tournament.competitors.find((competitor) => competitor.entryId === entryId) ?? null;
  // Who a free place waits for, e.g. "Sieger Spiel 5".
  const originOf = (match: TournamentMatch, side: Side) => {
    for (const other of ordered.filter((entry) => entry.group === null)) {
      for (const [slot, who] of [
        [winnerSlot(other, total), 'Sieger'], [loserSlot(other, total, withThirdPlace), 'Verlierer'],
      ] as const) {
        if (slot && slot.round === match.round && slot.position === match.position
          && slot.thirdPlace === match.thirdPlace && slot.side === side) {
          // A decided match that sends nobody here: both of its players dropped out, or one was never there.
          return isDecided(other) ? 'Kein Teilnehmer' : `${who} Spiel ${numberOf(other)}`;
        }
      }
    }
    // The first round after a group stage is filled by the tables.
    if (tournament.format === 'groups' && match.round === 1 && !match.thirdPlace) {
      if (tournament.knockoutStartedAt) return 'Kein Teilnehmer';
      return qualifierLabel(groupKnockoutSlots(tournament.groupCount!, tournament.advancing!)[match.position]![side]);
    }
    return 'Offen';
  };
  const roundNameOf = (match: TournamentMatch) => {
    if (match.group === null) return roundKeyLabel(roundKey(match, total));
    const matchday = roundKeyLabel(matchdayKey(match.round));
    return tournament.format === 'groups' ? `${groupName(match.group)} · ${matchday}` : matchday;
  };
  // The announced start of the round of a match. The first matchday, or the first round of a plain knockout, begins
  // with the tournament.
  const timeOf = (match: TournamentMatch) => {
    if (match.round === 1 && (match.group !== null || tournament.format === 'knockout')) return tournament.startsAt;
    return tournament.roundTimes[match.group === null ? roundKey(match, total) : matchdayKey(match.round)];
  };
  return {
    total,
    ordered,
    numberOf,
    competitorOf,
    nameOf: (match: TournamentMatch, side: Side) =>
      competitorOf(side === 'home' ? match.homeEntryId : match.awayEntryId)?.name ?? originOf(match, side),
    roundNameOf,
    timeOf,
  };
}

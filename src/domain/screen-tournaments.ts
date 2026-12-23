// The slide of a running tournament on the projector: the knockout tree cut to the round being played, the tables of
// the groups or the ranking. Only what everyone may see: names, places and entered results.
import type { Language } from './i18n/languages';
import type { Texts } from './i18n/texts';
import { groupName, groupTables, knockoutSize, scoreDifference, type Standing } from './tournament-groups';
import { isDecided, roundCount, roundKey, roundKeyLabel, winnerOf } from './tournament-knockout';
import { formatAttempt, ranking } from './tournament-leaderboard';
import type { TournamentDetail, TournamentMatch } from './tournaments';

// Up to this many matches of a round fit below each other. A larger round is shown alone, in several columns.
const screenColumnMatches = 4;
// Rows of one table; with more than four groups there are two lines of tables, so each is shorter.
const screenTableRows = 8;
const screenSmallTableRows = 4;

type ScreenSide = {
  // Null while nobody has reached this place.
  name: string | null;
  score: number | null;
  won: boolean;
};

type ScreenMatch = { id: string; position: number; home: ScreenSide; away: ScreenSide };

type ScreenRound = {
  label: string;
  // Places of the round from the top, so the matches of the columns line up; null is a bye.
  matches: (ScreenMatch | null)[];
  // The match for third place stands below the final.
  thirdPlace: ScreenMatch | null;
};

type ScreenColumn = 'played' | 'difference' | 'points' | 'best';

type ScreenTable = {
  // The name of the group, or null without groups.
  label: string | null;
  rows: { place: number; name: string; values: string[] }[];
};

type ScreenBoard =
  | { kind: 'tree'; rounds: ScreenRound[] }
  | { kind: 'round'; matches: ScreenMatch[] }
  // `more` counts the rows that do not fit, over all tables.
  | { kind: 'tables'; columns: ScreenColumn[]; tables: ScreenTable[]; more: number };

export type ScreenTournament = {
  id: string;
  title: string;
  // The round, "Table", "Group stage" or "Ranking".
  stage: string;
  board: ScreenBoard;
};

export type ScreenTournamentSource = Pick<TournamentDetail,
  'id' | 'title' | 'format' | 'scoring' | 'groupCount' | 'advancing' | 'knockoutStartedAt' | 'competitors' | 'matches' | 'attempts'>;

type Words = { tournaments: Texts['tournaments']; table: string; groups: string; ranking: string };

// Null if there is nothing to show yet.
export function screenTournament(source: ScreenTournamentSource, words: Words, language: Language): ScreenTournament | null {
  const { id, title, format } = source;
  const names = new Map(source.competitors.map((competitor) => [competitor.entryId, competitor.name]));
  if (format === 'leaderboard') {
    const scoring = source.scoring!;
    const placed = ranking(scoring, source.competitors.map((entry) => entry.entryId), source.attempts)
      .flatMap(({ entryId, place, best }) => (place === null ? [] : [{
        place, name: names.get(entryId)!, values: [formatAttempt(scoring, best!, language)],
      }]));
    return {
      id, title, stage: words.ranking,
      board: { kind: 'tables', columns: ['best'], ...splitColumns(placed) },
    };
  }
  if (format === 'round_robin' || (format === 'groups' && !source.knockoutStartedAt)) {
    const tables = groupTables(source.competitors, source.matches);
    if (tables.length === 0) return null;
    const columns: ScreenColumn[] = ['played', 'difference', 'points'];
    const rowsOf = (rows: Standing[]) => rows.map((row) => ({
      place: row.place, name: names.get(row.entryId)!,
      values: [String(row.played), signed(scoreDifference(row)), String(row.points)],
    }));
    if (format === 'round_robin') {
      return { id, title, stage: words.table, board: { kind: 'tables', columns, ...splitColumns(rowsOf(tables[0]!.rows)) } };
    }
    const limit = tables.length > 4 ? screenSmallTableRows : screenTableRows;
    return {
      id, title, stage: words.groups,
      board: {
        kind: 'tables', columns,
        tables: tables.map(({ group, rows }) => ({
          label: groupName(group, words.tournaments), rows: rowsOf(rows).slice(0, limit),
        })),
        more: tables.reduce((sum, { rows }) => sum + Math.max(0, rows.length - limit), 0),
      },
    };
  }
  return knockoutSlide(source, names, words.tournaments);
}

const signed = (value: number) => (value > 0 ? `+${value}` : String(value).replace('-', '−'));

// One long table continues in a second one beside it.
function splitColumns(rows: ScreenTable['rows']): { tables: ScreenTable[]; more: number } {
  const shown = rows.slice(0, screenTableRows * 2);
  const tables: ScreenTable[] = [];
  for (let start = 0; start < shown.length; start += screenTableRows) {
    tables.push({ label: null, rows: shown.slice(start, start + screenTableRows) });
  }
  return { tables, more: rows.length - shown.length };
}

function knockoutSlide(
  source: ScreenTournamentSource, names: ReadonlyMap<string, string>, texts: Texts['tournaments'],
): ScreenTournament | null {
  const matches = source.matches.filter((match) => match.group === null);
  if (matches.length === 0) return null;
  const total = roundCount(knockoutSize(source, source.competitors.length));
  // The round being played is the first with a match without a result.
  const current = Math.min(total, ...matches.filter((match) => !isDecided(match)).map((match) => match.round));
  const label = (round: number) => roundKeyLabel(roundKey({ round, thirdPlace: false }, total), texts);
  const side = (match: TournamentMatch, entryId: string | null, score: number | null): ScreenSide => ({
    name: (entryId && names.get(entryId)) || null, score, won: entryId !== null && winnerOf(match) === entryId,
  });
  const shown = (match: TournamentMatch): ScreenMatch => ({
    id: match.id, position: match.position,
    home: side(match, match.homeEntryId, match.homeScore), away: side(match, match.awayEntryId, match.awayScore),
  });
  const ofRound = (round: number) => matches.filter((match) => match.round === round && !match.thirdPlace)
    .sort((a, b) => a.position - b.position).map(shown);
  const slide = { id: source.id, title: source.title, stage: label(current) };
  if (2 ** (total - current) > screenColumnMatches) return { ...slide, board: { kind: 'round', matches: ofRound(current) } };
  // At the final the semi-finals stay beside it.
  const first = Math.max(1, Math.min(current, total - 1));
  const third = matches.find((match) => match.thirdPlace);
  const rounds = Array.from({ length: total - first + 1 }, (_, index): ScreenRound => {
    const round = first + index;
    const ordered = ofRound(round);
    return {
      label: label(round),
      matches: Array.from({ length: 2 ** (total - round) }, (_, position) =>
        ordered.find((match) => match.position === position) ?? null),
      thirdPlace: round === total && third ? shown(third) : null,
    };
  });
  return { ...slide, board: { kind: 'tree', rounds } };
}

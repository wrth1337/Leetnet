'use client';

import { groupName, groupTables, matchdayKey, scoreDifference, type Standing } from '@/domain/tournament-groups';
import { describeMatches } from '@/domain/tournament-matches';
import { matchState, matchStateLabels, roundKeyLabel } from '@/domain/tournament-knockout';
import { hasStarted, type TournamentDetail, type TournamentMatch } from '@/domain/tournaments';
import { EmptyState } from '@/ui/components/empty-state';
import { StatusDot } from '@/ui/components/status-dot';
import type { MatchLink } from './bracket';
import { BeforeDraw } from './bracket-tab';
import { CompetitorName } from './competitor-name';
import { MatchSplit, type MatchTabProps } from './match-split';
import { SeedingPreview } from './seeding-preview';
import { startTime } from './start-time';
import { useLanguage } from '@/ui/i18n/language-provider';

// The tab "Tabelle" of a round robin and "Gruppen" of a group stage: each group with its table and matchdays, and
// before the start the leaders' preview of the draw.
export function StandingsTab(props: MatchTabProps) {
  const { tournament, state, canManage, now, onChanged } = props;
  const roundRobin = tournament.format === 'round_robin';
  const matches = tournament.matches.filter((match) => match.group !== null);
  if (matches.length === 0) {
    if (state === 'cancelled') return <EmptyState>Das Turnier wurde vor dem Start abgesagt.</EmptyState>;
    if (!canManage || hasStarted(state)) {
      return <EmptyState>{roundRobin ? 'Die Tabelle erscheint mit dem Start.' : 'Die Gruppen erscheinen mit dem Start.'}</EmptyState>;
    }
    if (tournament.seeding && state === 'closed') return <SeedingPreview tournament={tournament} onChanged={onChanged} />;
    return <BeforeDraw tournament={tournament} open={state === 'open'} />;
  }
  return (
    <MatchSplit {...props} tab={roundRobin ? 'table' : 'groups'} matches={matches}>
      {(matchLink, selectedId) => groupTables(tournament.competitors, matches).map(({ group, rows }) => {
        const title = roundRobin ? 'Tabelle' : groupName(group);
        return (
          <section key={group} className="group" aria-labelledby={`group-${group}`}>
            <h2 id={`group-${group}`}>{title}</h2>
            {!roundRobin && (
              <p className="group-hint">
                {tournament.advancing === 1 ? 'Der Erste kommt weiter.' : 'Die ersten zwei kommen weiter.'}
              </p>
            )}
            <Table tournament={tournament} rows={rows} label={title} />
            <Matchdays tournament={tournament} matches={matches.filter((match) => match.group === group)} group={group}
              now={now} matchLink={matchLink} selectedId={selectedId} />
          </section>
        );
      })}
    </MatchSplit>
  );
}

// Narrow screens keep one row per participant and leave out wins, draws and losses, so places stay comparable.
const columns: { short: string; long: string; extra?: boolean; value: (row: Standing) => number | string }[] = [
  { short: 'Sp.', long: 'Spiele', value: (row) => row.played },
  { short: 'S', long: 'Siege', extra: true, value: (row) => row.won },
  { short: 'U', long: 'Unentschieden', extra: true, value: (row) => row.drawn },
  { short: 'N', long: 'Niederlagen', extra: true, value: (row) => row.lost },
  { short: 'Diff.', long: 'Differenz', value: (row) => {
    const difference = scoreDifference(row);
    return difference > 0 ? `+${difference}` : String(difference).replace('-', '−');
  } },
  { short: 'Pkt.', long: 'Punkte', value: (row) => row.points },
];

function Table({ tournament, rows, label }: { tournament: TournamentDetail; rows: Standing[]; label: string }) {
  return (
    <table className="data-table standings">
      <caption className="visually-hidden">{label}</caption>
      <thead>
        <tr>
          <th scope="col" className="standings-number"><span aria-hidden="true">Pl.</span><span className="visually-hidden">Platz</span></th>
          <th scope="col">{tournament.entryKind === 'team' ? 'Team' : 'Teilnehmer'}</th>
          {columns.map((column) => (
            <th key={column.short} scope="col" className="standings-number" data-extra={column.extra || undefined}>
              <span aria-hidden="true">{column.short}</span><span className="visually-hidden">{column.long}</span>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => {
          const mine = tournament.competitors.some((entry) => entry.entryId === row.entryId && entry.mine);
          return (
            <tr key={row.entryId} data-mine={mine || undefined}>
              <td className="standings-number">{row.place}</td>
              <th scope="row">
                <span className="standings-name">
                  <CompetitorName tournament={tournament} entryId={row.entryId} />
                  {mine && <span className="match-mine">Du</span>}
                  {row.withdrawn && <StatusDot tone="warning">Ausgeschieden</StatusDot>}
                </span>
              </th>
              {columns.map((column) => (
                <td key={column.short} className="standings-number" data-extra={column.extra || undefined}>{column.value(row)}</td>
              ))}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function Matchdays({ tournament, matches, group, now, matchLink, selectedId }: {
  tournament: TournamentDetail; matches: TournamentMatch[]; group: number; now: number;
  matchLink: MatchLink; selectedId: string | null;
}) {
  const language = useLanguage();
  const described = describeMatches(tournament, tournament.matches, tournament.entryCount);
  const days = [...new Set(matches.map((match) => match.round))].sort((a, b) => a - b);
  return days.map((day) => {
    const ofDay = matches.filter((match) => match.round === day).sort((a, b) => a.position - b.position);
    const time = described.timeOf(ofDay[0]!);
    return (
      <section key={day} className="matchday" aria-labelledby={`matchday-${group}-${day}`}>
        <h3 id={`matchday-${group}-${day}`}>
          {roundKeyLabel(matchdayKey(day))}
          {time && <span>{startTime(language, time, now)}</span>}
        </h3>
        <ul className="list-rows">
          {ofDay.map((match) => {
            const state = matchStateLabels[matchState(match)];
            const walkover = match.walkover && (match.walkover === 'none' ? 'ohne Sieger' : 'kampflos');
            return (
              <li key={match.id}>
                <a className="list-row group-match" {...matchLink(match.id)} aria-current={match.id === selectedId ? 'true' : undefined}>
                  <span className="group-match-number">Spiel {described.numberOf(match)}</span>
                  <span className="group-match-sides">
                    <span data-winner={match.walkover === 'home' || (match.homeScore ?? 0) > (match.awayScore ?? 0) || undefined}>
                      {described.nameOf(match, 'home')}
                    </span>
                    <span className="group-match-score">
                      {match.homeScore !== null ? `${match.homeScore}\u00a0:\u00a0${match.awayScore}` : walkover ?? 'gegen'}
                    </span>
                    <span data-winner={match.walkover === 'away' || (match.awayScore ?? 0) > (match.homeScore ?? 0) || undefined}>
                      {described.nameOf(match, 'away')}
                    </span>
                  </span>
                  <StatusDot tone={state.tone}>{state.text}</StatusDot>
                </a>
              </li>
            );
          })}
        </ul>
      </section>
    );
  });
}

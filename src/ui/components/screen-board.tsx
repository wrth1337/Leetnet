// The boards of the tournament slides on the projector: the knockout tree, one large round, the tables and the latest
// results. Nothing here
// can be opened; a winner is bold and carries a check, an open place says so.
import { CheckIcon } from '@/ui/icons';

type ScreenBoardSide = { name: string | null; score: number | null; won: boolean };
type ScreenBoardMatch = { id: string; home: ScreenBoardSide; away: ScreenBoardSide };
type Words = { open: string; winner: string };

function Match({ match, words }: { match: ScreenBoardMatch; words: Words }) {
  return (
    <div className="screen-match">
      {[match.home, match.away].map((side, index) => (
        <p key={index} data-won={side.won || undefined} data-open={side.name === null || undefined}>
          <span className="screen-match-name">{side.name ?? words.open}</span>
          {side.won && <><CheckIcon /><span className="visually-hidden">{words.winner}</span></>}
          {side.score !== null && <span>{side.score}</span>}
        </p>
      ))}
    </div>
  );
}

// One column per round; a match stands between the two that lead to it.
export function ScreenTree({ rounds, words }: {
  rounds: readonly {
    label: string; matches: readonly (ScreenBoardMatch | null)[];
    thirdPlace: { label: string; match: ScreenBoardMatch } | null;
  }[];
  words: Words;
}) {
  return (
    <div className="screen-board screen-tree">
      {rounds.map((round) => (
        <section key={round.label} aria-label={round.label}>
          <h3 className="screen-board-label">{round.label}</h3>
          <ol>
            {round.matches.map((match, position) => (
              <li key={position} aria-hidden={match ? undefined : true}>
                {match && <Match match={match} words={words} />}
              </li>
            ))}
          </ol>
          {round.thirdPlace && (
            <div className="screen-third">
              <h3 className="screen-board-label">{round.thirdPlace.label}</h3>
              <Match match={round.thirdPlace.match} words={words} />
            </div>
          )}
        </section>
      ))}
    </div>
  );
}

// A round too large for a tree: its matches alone, column by column.
export function ScreenMatches({ label, matches, words }: {
  label: string; matches: readonly ScreenBoardMatch[]; words: Words;
}) {
  return (
    <ol className="screen-board screen-matches" aria-label={label}
      data-dense={matches.length > 16 || undefined}>
      {matches.map((match) => <li key={match.id}><Match match={match} words={words} /></li>)}
    </ol>
  );
}

// The latest results, newest first: the pairing with its score, below it where and when.
export function ScreenResults({ label, winner, results }: {
  label: string; winner: string;
  results: readonly { id: string; home: string; away: string; homeScore: number; awayScore: number;
    tournament: string; age: string }[];
}) {
  const side = (name: string, won: boolean) => (
    <span className="screen-result-side" data-won={won || undefined}>
      <span className="screen-match-name">{name}</span>
      {won && <><CheckIcon /><span className="visually-hidden">{winner}</span></>}
    </span>
  );
  return (
    <ol className="screen-board screen-results" aria-label={label}>
      {results.map(({ id, home, away, homeScore, awayScore, tournament, age }) => (
        <li key={id}>
          <p className="screen-result-pairing">
            {side(home, homeScore > awayScore)}
            <span className="screen-result-score">{homeScore}:{awayScore}</span>
            {side(away, awayScore > homeScore)}
          </p>
          <p className="screen-result-meta"><span>{tournament}</span><span>· {age}</span></p>
        </li>
      ))}
    </ol>
  );
}

export function ScreenTables({ label, columns, tables, more }: {
  label: string;
  // The first heading belongs to the place, the second to the name, then one per value.
  columns: readonly { short: string; long: string }[];
  tables: readonly { label: string | null; rows: readonly { place: number; name: string; values: readonly string[] }[] }[];
  more: string | null;
}) {
  return (
    <div className="screen-board">
      <div className="screen-tables" data-count={tables.length}>
        {tables.map((table, index) => (
          <table key={index} className="screen-table">
            <caption className={table.label ? 'screen-board-label' : 'visually-hidden'}>{table.label ?? label}</caption>
            <thead>
              <tr>
                {columns.map((column) => (
                  <th key={column.long} scope="col">
                    <span aria-hidden="true">{column.short}</span><span className="visually-hidden">{column.long}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {table.rows.map((row) => (
                <tr key={row.place}>
                  <td>{row.place}</td>
                  <th scope="row">{row.name}</th>
                  {row.values.map((value, column) => <td key={column}>{value}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        ))}
      </div>
      {more && <p className="screen-board-label">{more}</p>}
    </div>
  );
}

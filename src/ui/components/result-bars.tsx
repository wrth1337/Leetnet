'use client';

import { percentOfVoters } from '@/domain/polls';
import { useTexts } from '@/ui/i18n/language-provider';

export type ResultBarRow = { id: string; label: string; votes: number; own: boolean };

// The result of a poll: one bar per answer with its share of the voters in percent and the number of votes. The own
// answer is marked with a word besides the accent, so colour is not the only sign. Used for the poll of an announcement.
export function ResultBars({ rows, voters }: { rows: readonly ResultBarRow[]; voters: number }) {
  const texts = useTexts().content.announcements.poll;
  return (
    <ul className="result-bars" aria-label={texts.resultGroup}>
      {rows.map((row) => {
        const percent = percentOfVoters(row.votes, voters);
        return (
          <li key={row.id} className="result-bar" data-own={row.own || undefined}>
            <p className="result-bar-head">
              <span className="result-bar-label">{row.label}</span>
              {row.own && <span className="result-bar-own">{texts.yourVote}</span>}
              <span className="result-bar-value">{`${row.votes} · ${percent} %`}</span>
            </p>
            {/* The width is an attribute: the Content-Security-Policy drops style attributes of the server's markup. */}
            <span className="result-bar-track" aria-hidden="true"><svg className="result-bar-fill" width={`${percent}%`} /></span>
          </li>
        );
      })}
    </ul>
  );
}

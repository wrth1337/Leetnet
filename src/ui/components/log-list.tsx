import type { ReactNode } from 'react';

export type LogLine = { id: string; at: string; time: string; actor: ReactNode; action: string; text: ReactNode };

// A technical log: one line per entry with time, actor, action key and sentence, in a monospaced font, newest first.
// The sentences are English whatever the language of the interface.
export function LogList({ label, lines }: { label: string; lines: readonly LogLine[] }) {
  return (
    <ol className="log-list" aria-label={label}>
      {lines.map((line) => (
        <li key={line.id} className="log-line">
          <time dateTime={line.at}>{line.time}</time>
          <span className="log-actor">{line.actor}</span>
          <span className="log-action">{line.action}</span>
          <span className="log-text" lang="en">{line.text}</span>
        </li>
      ))}
    </ol>
  );
}

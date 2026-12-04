import type { ReactNode } from 'react';

export type StatusTone = 'neutral' | 'success' | 'warning' | 'danger';

// A coloured dot next to the state in words, or alone with `label` as its accessible name.
export function StatusDot({ tone = 'neutral', label, children }: { tone?: StatusTone; label?: string; children?: ReactNode }) {
  return (
    <span className={`status status-${tone}`} role={label ? 'img' : undefined} aria-label={label}>
      <span className="status-dot" aria-hidden="true" />
      {children}
    </span>
  );
}

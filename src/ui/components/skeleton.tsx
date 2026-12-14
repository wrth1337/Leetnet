'use client';

import { useTexts } from '@/ui/i18n/language-provider';

// Placeholder rows in the shape of the later content. The stylesheet shows them only after 300 ms,
// so fast answers do not flicker.
// With a `label` saying what is loading, it is announced as a status.
export function Skeleton({ rows = 3, label, className }: { rows?: number; label?: string; className?: string }) {
  const loading = useTexts().common.loading;
  return (
    <div className={className ? `skeleton ${className}` : 'skeleton'} role={label ? 'status' : undefined} aria-busy="true">
      <span className="visually-hidden">{label ?? loading}</span>
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="skeleton-row" aria-hidden="true">
          <span className="skeleton-circle" />
          <span className="skeleton-lines">
            <span className="skeleton-line" />
            <span className="skeleton-line skeleton-line-short" />
          </span>
        </div>
      ))}
    </div>
  );
}

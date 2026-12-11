'use client';

import { useTexts } from '@/ui/i18n/language-provider';

// Placeholder rows in the shape of the later content. The stylesheet shows them only after 300 ms,
// so fast answers do not flicker.
export function Skeleton({ rows = 3 }: { rows?: number }) {
  const loading = useTexts().common.loading;
  return (
    <div className="skeleton" aria-busy="true">
      <span className="visually-hidden">{loading}</span>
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

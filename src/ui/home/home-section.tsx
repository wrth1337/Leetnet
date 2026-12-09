import type { ReactNode } from 'react';
import { EmptyState } from '@/ui/components/empty-state';
import { RetryButton } from './retry-button';

// One section of the home page. Each loads for itself: `failure` replaces only the content of this one.
export function HomeSection({ id, title, actions, failure, children }: {
  id: string;
  title: string;
  actions?: ReactNode;
  failure?: string | null;
  children?: ReactNode;
}) {
  return (
    <section className="home-section" aria-labelledby={id}>
      <div className="home-section-head">
        <h2 id={id}>{title}</h2>
        {actions && <div className="home-section-actions">{actions}</div>}
      </div>
      {failure ? <EmptyState kind="error" compact action={<RetryButton />}>{failure}</EmptyState> : children}
    </section>
  );
}

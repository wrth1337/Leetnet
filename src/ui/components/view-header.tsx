'use client';

import type { ReactNode } from 'react';
import { useTexts } from '@/ui/i18n/language-provider';
import { AppLink } from './app-link';

// The last crumb is the current view; it has no `href`.
export type Crumb = { label: string; href?: string };

// The head of a view (docs/design-system.md, "Content surface"): breadcrumbs, the title with an optional count or
// badge and at most one primary action, before it at most one secondary one. `children` follow below the title, e.g. who wrote the content and when.
export function ViewHeader({ crumbs, eyebrow, title, titleId, level = 1, count, badge, action, children }: {
  crumbs?: Crumb[];
  // A small line above the title, such as the date on the home page.
  eyebrow?: string;
  title: string;
  titleId?: string;
  // Only the component gallery, which has a first heading of its own, uses another level.
  level?: 1 | 2;
  count?: number;
  badge?: ReactNode;
  action?: ReactNode;
  children?: ReactNode;
}) {
  const Heading = level === 1 ? 'h1' : 'h2';
  const texts = useTexts().common;
  return (
    <header className="view-header">
      {crumbs && (
        <nav className="view-breadcrumb" aria-label={texts.breadcrumb}>
          <ol>
            {crumbs.map((crumb, index) => (
              <li key={index} aria-current={index === crumbs.length - 1 ? 'page' : undefined}>
                {crumb.href ? <AppLink href={crumb.href}>{crumb.label}</AppLink> : crumb.label}
              </li>
            ))}
          </ol>
        </nav>
      )}
      {eyebrow && <p className="view-eyebrow">{eyebrow}</p>}
      <div className="view-title">
        <Heading id={titleId}>{title}</Heading>
        {count !== undefined && <span className="view-count">{count}</span>}
        {badge}
        {action && <div className="view-title-action">{action}</div>}
      </div>
      {children}
    </header>
  );
}

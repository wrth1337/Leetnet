import type { ComponentProps } from 'react';

// Related content on a raised surface with its own title, e.g. one form of "My account" or the sign-in.
export function Card({ title, titleId, level = 2, className, children, ...sectionProps }: ComponentProps<'section'> & {
  title: string;
  titleId: string;
  // 1 where the card is the whole view, as on status pages.
  level?: 1 | 2;
}) {
  const Heading = level === 1 ? 'h1' : 'h2';
  return (
    <section className={className ? `card ${className}` : 'card'} aria-labelledby={titleId} {...sectionProps}>
      <Heading id={titleId} className="card-title">{title}</Heading>
      {children}
    </section>
  );
}

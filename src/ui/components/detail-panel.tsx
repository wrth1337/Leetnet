'use client';

import type { MouseEvent, ReactNode, Ref } from 'react';
import { IconButton } from '@/ui/components/button';
import { useEscape } from '@/ui/components/shortcuts';
import { useTexts } from '@/ui/i18n/language-provider';
import { CloseIcon } from '@/ui/icons';

// The panel to the right of a list: who or what is selected, its properties and the actions for it.
// On narrow screens it takes the place of the list, and `back` leads to it again. Escape closes it.
export function DetailPanel({ title, avatar, status, properties, actions, back, headingRef, onClose, children }: {
  title: string;
  avatar?: ReactNode;
  status?: ReactNode;
  properties: readonly { term: string; value: ReactNode }[];
  actions?: ReactNode;
  back?: { href: string; onClick: (event: MouseEvent<HTMLAnchorElement>) => void };
  headingRef?: Ref<HTMLHeadingElement>;
  onClose?: () => void;
  // Further sections between the properties and the actions, e.g. memberships.
  children?: ReactNode;
}) {
  const texts = useTexts().common;
  useEscape(onClose);
  return (
    <aside className="detail-panel" aria-label={texts.detailsOf(title)}>
      {back && <a className="detail-back" {...back}>{texts.back}</a>}
      <div className="detail-head">
        {avatar}
        <div className="detail-title">
          <h2 ref={headingRef} tabIndex={-1}>{title}</h2>
          {status}
        </div>
        {onClose && <IconButton variant="ghost" size="sm" label={texts.close} onClick={onClose}><CloseIcon /></IconButton>}
      </div>
      <dl className="detail-properties">
        {properties.map(({ term, value }) => (
          <div key={term}>
            <dt>{term}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {children}
      {actions && <div className="detail-actions">{actions}</div>}
    </aside>
  );
}

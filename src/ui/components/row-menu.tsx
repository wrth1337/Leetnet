'use client';

import type { ReactNode } from 'react';
import { DisclosureMenu } from '@/ui/components/disclosure-menu';
import { MoreIcon } from '@/ui/icons';
import { useTexts } from '@/ui/i18n/language-provider';

// The actions of one table or list row behind one button. `children` are the <li> items.
// The list is placed against the window, so a scrolling table cannot clip it.
export function RowMenu({ name, children }: { name: string; children: ReactNode }) {
  const texts = useTexts();
  return (
    <DisclosureMenu floating lazy className="row-menu" buttonClassName="button button-ghost button-sm" accessibleName={texts.common.rowActions(name)}
      label={<MoreIcon />}>
      {children}
    </DisclosureMenu>
  );
}

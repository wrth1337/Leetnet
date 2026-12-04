'use client';

import type { ReactNode } from 'react';
import { DisclosureMenu } from '@/ui/components/disclosure-menu';
import { MoreIcon } from '@/ui/icons';

// The actions of one table or list row behind one button. `children` are the <li> items.
// The list is placed against the window, so a scrolling table cannot clip it.
export function RowMenu({ name, children }: { name: string; children: ReactNode }) {
  return (
    <DisclosureMenu floating className="row-menu" buttonClassName="button button-sm" accessibleName={`Aktionen: ${name}`}
      label={<MoreIcon />}>
      {children}
    </DisclosureMenu>
  );
}

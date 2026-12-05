import type { ReactNode } from 'react';
import type { GroupColor } from '@/domain/group-colors';
import { CloseIcon } from '@/ui/icons';

// Groups and other memberships as small rounded tags.
export function Chips({ label, children }: { label: string; children: ReactNode }) {
  return <ul className="chips" aria-label={label}>{children}</ul>;
}

// With `remove` the chip carries a button that takes the membership away; `remove.label` names it.
export function Chip({ color, remove, children }: {
  // Only for groups; use `GroupChip`.
  color?: GroupColor;
  remove?: { label: string; disabled?: boolean; onRemove: () => void };
  children: ReactNode;
}) {
  return (
    <li className="chip" data-color={color}>
      {children}
      {remove && (
        <button type="button" className="chip-remove" aria-label={remove.label} title={remove.label}
          disabled={remove.disabled} onClick={remove.onRemove}>
          <CloseIcon />
        </button>
      )}
    </li>
  );
}

'use client';

import { useTexts } from '@/ui/i18n/language-provider';
import { Chips } from '@/ui/components/chip';
import { GroupChip } from '@/ui/components/group-chip';
import { LockIcon } from '@/ui/icons';
import type { GroupColor } from '@/domain/group-colors';

type Group = { id: string; name: string; color: GroupColor };

// The lock and the groups of a restricted page. A page everyone reads shows nothing.
export function PageReaders({ readers }: { readers: readonly Group[] }) {
  const texts = useTexts().content.pages;
  if (readers.length === 0) return null;
  return (
    <div className="page-readers">
      <LockIcon />
      <Chips label={texts.readableOnlyFor}>
        {readers.map((group) => <GroupChip key={group.id} color={group.color}>{group.name}</GroupChip>)}
      </Chips>
    </div>
  );
}

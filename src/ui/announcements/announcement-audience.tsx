'use client';

import { useTexts } from '@/ui/i18n/language-provider';
import { Chips } from '@/ui/components/chip';
import { GroupChip } from '@/ui/components/group-chip';
import type { GroupColor } from '@/domain/group-colors';

type Group = { id: string; name: string; color: GroupColor };

// Who a restricted announcement is for. One for everyone shows nothing.
export function AnnouncementAudience({ audience }: { audience: readonly Group[] }) {
  const texts = useTexts().content.announcements;
  if (audience.length === 0) return null;
  return (
    <div className="announcement-audience">
      <Chips label={texts.visibleFor}>
        {audience.map((group) => (
          <GroupChip key={group.id} color={group.color}>{audience.length === 1 ? texts.only(group.name) : group.name}</GroupChip>
        ))}
      </Chips>
    </div>
  );
}

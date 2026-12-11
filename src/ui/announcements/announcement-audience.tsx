'use client';

import { useTexts } from '@/ui/i18n/language-provider';
import { Chips } from '@/ui/components/chip';
import { GroupChip } from '@/ui/components/group-chip';
import type { GroupColor } from '@/domain/group-colors';

type Group = { id: string; name: string; color: GroupColor };

// Who an announcement is for: its groups, or the neutral chip "everyone".
export function AnnouncementAudience({ audience }: { audience: readonly Group[] }) {
  const texts = useTexts().content.announcements;
  return (
    <div className="announcement-audience">
      <Chips label={texts.visibleFor}>
        {audience.length === 0
          ? <GroupChip color="neutral">{texts.everyone}</GroupChip>
          : audience.map((group) => <GroupChip key={group.id} color={group.color}>{group.name}</GroupChip>)}
      </Chips>
    </div>
  );
}

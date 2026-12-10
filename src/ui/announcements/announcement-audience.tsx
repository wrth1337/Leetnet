import { Chips } from '@/ui/components/chip';
import { GroupChip } from '@/ui/components/group-chip';
import type { GroupColor } from '@/domain/group-colors';

type Group = { id: string; name: string; color: GroupColor };

// Who an announcement is for: its groups, or the neutral chip "Alle".
export function AnnouncementAudience({ audience }: { audience: readonly Group[] }) {
  return (
    <div className="announcement-audience">
      <Chips label="Sichtbar für">
        {audience.length === 0
          ? <GroupChip color="neutral">Alle</GroupChip>
          : audience.map((group) => <GroupChip key={group.id} color={group.color}>{group.name}</GroupChip>)}
      </Chips>
    </div>
  );
}

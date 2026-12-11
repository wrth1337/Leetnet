'use client';

import { useTexts } from '@/ui/i18n/language-provider';
import { GroupTag } from '@/ui/components/group-chip';
import type { GroupColor } from '@/domain/group-colors';

type Group = { id: string; name: string; color: GroupColor };

export type AudienceTexts = { legend: string; everyone: string; groupsLabel: string; help: string };

// Who something is for, in an editor: everyone, or the groups ticked below. Pages and announcements send the same
// field names.
export function GroupAudienceField({ texts, groups, restricted, selected, onChange }: {
  texts: AudienceTexts;
  groups: readonly Group[];
  restricted: boolean;
  selected: readonly string[];
  onChange: (restricted: boolean, selected: string[]) => void;
}) {
  const onlyGroups = useTexts().content.editor.onlyGroups;
  return (
    <fieldset className="audience-field" aria-describedby="audience-help">
      <legend>{texts.legend}</legend>
      <label>
        <input type="radio" name="readers" value="all" checked={!restricted} onChange={() => onChange(false, [...selected])} />
        {texts.everyone}
      </label>
      <label>
        <input type="radio" name="readers" value="groups" checked={restricted} onChange={() => onChange(true, [...selected])} />
        {onlyGroups}
      </label>
      {restricted && (
        <div className="audience-groups" role="group" aria-label={texts.groupsLabel}>
          {groups.map((group) => (
            <label key={group.id}>
              <input type="checkbox" name="readerGroupIds" value={group.id} checked={selected.includes(group.id)}
                onChange={(event) => onChange(true, event.target.checked
                  ? [...selected, group.id] : selected.filter((id) => id !== group.id))} />
              <GroupTag color={group.color}>{group.name}</GroupTag>
            </label>
          ))}
        </div>
      )}
      <p id="audience-help" className="form-help">{texts.help}</p>
    </fieldset>
  );
}

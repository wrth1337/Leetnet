import type { GroupColor } from '@/domain/group-colors';
import type { Texts } from '@/domain/i18n/texts';
import { hasSwitchableGrants, type GroupRole } from '@/domain/group-protection';
import { GroupTag } from '@/ui/components/group-chip';
import { Notice } from '@/ui/components/notice';
import { AppLink } from '@/ui/components/app-link';
import { LockIcon } from '@/ui/icons';

// One column per kind of resource whose access is granted per group.
export type ResourceGrantColumn = {
  key: string;
  label: string;
  // The area of these resources is switched off; its grants are kept.
  off: boolean;
  // By group ID; a group without an entry has no access to any resource of this kind.
  byGroup: ReadonlyMap<string, readonly { id: string; name: string; rights: string; locked?: boolean }[]>;
};

type Permissions = Texts['admin']['permissions'];

type Props = {
  groups: readonly { id: string; name: string; color: GroupColor; role: GroupRole }[];
  columns: readonly ResourceGrantColumn[];
};

// Read only: each grant is changed where its resource is managed.
export function ResourceGrants({ texts, data }: { texts: Permissions; data: Props | null }) {
  return (
    <section className="admin-section" aria-labelledby="resource-grants-title">
        <h2 id="resource-grants-title">{texts.grants.title}</h2>
        {data === null ? (
          <Notice kind="error">{texts.grants.loadFailed}</Notice>
        ) : (
          <>
            <p className="admin-hint">{texts.grants.hint}</p>
            <p className="admin-links">
              <AppLink href="/admin/chat-rooms">{texts.grants.changeRooms}</AppLink>
              <AppLink href="/admin/files">{texts.grants.changeFiles}</AppLink>
              <AppLink href="/admin/pages">{texts.grants.changePages}</AppLink>
            </p>
            <GrantTable texts={texts} {...data} />
          </>
        )}
    </section>
  );
}

// On narrow screens the column heads are gone, so the cells carry the hint.
const labelOf = (texts: Permissions, { label, off }: ResourceGrantColumn) => off ? texts.withFeatureOff(label) : label;

function GrantTable({ texts, groups, columns }: Props & { texts: Permissions }) {
  return (
    <div className="table-scroll">
      <table className="data-table data-table-cards resource-grants">
        <caption className="visually-hidden">{texts.grants.caption}</caption>
        <thead>
          <tr>
            <th scope="col">{texts.group}</th>
            {columns.map((column) => (
              <th scope="col" key={column.key}>
                {column.label}
                {column.off && <span className="feature-off-note">{texts.featureOff}</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {groups.map((group) => (
            <tr key={group.id}>
              <th scope="row"><GroupTag color={group.color}>{group.name}</GroupTag></th>
              {hasSwitchableGrants(group.role)
                ? columns.map((column) => {
                  const grants = column.byGroup.get(group.id) ?? [];
                  return (
                    <td key={column.key} className={column.off ? 'feature-off-cell' : undefined} data-label={labelOf(texts, column)}>
                      {grants.length === 0 ? <span className="resource-grants-none">{texts.grants.none}</span> : (
                        <ul>
                          {grants.map((grant) => <li key={grant.id}>{grant.locked && <LockIcon />}{grant.name}: {grant.rights}</li>)}
                        </ul>
                      )}
                    </td>
                  );
                })
                : columns.map((column) => (
                  <td key={column.key} className={column.off ? 'feature-off-cell' : undefined} data-label={labelOf(texts, column)}><span className="resource-grants-none">{texts.allRights}</span></td>
                ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

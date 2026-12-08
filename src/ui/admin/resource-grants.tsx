import type { GroupColor } from '@/domain/group-colors';
import { hasSwitchableGrants, type GroupRole } from '@/domain/group-protection';
import { GroupTag } from '@/ui/components/group-chip';
import { Notice } from '@/ui/components/notice';
import { AppLink } from '@/ui/components/app-link';

// One column per kind of resource whose access is granted per group.
export type ResourceGrantColumn = {
  key: string;
  label: string;
  // By group ID; a group without an entry has no access to any resource of this kind.
  byGroup: ReadonlyMap<string, readonly { id: string; name: string; rights: string }[]>;
};

type Props = {
  groups: readonly { id: string; name: string; color: GroupColor; role: GroupRole }[];
  columns: readonly ResourceGrantColumn[];
};

// Read only: each grant is changed where its resource is managed.
export function ResourceGrants({ data }: { data: Props | null }) {
  return (
    <section className="admin-section" aria-labelledby="resource-grants-title">
        <h2 id="resource-grants-title">Freigaben</h2>
        {data === null ? (
          <Notice kind="error">Die Freigaben konnten nicht geladen werden. Lade die Seite erneut.</Notice>
        ) : (
          <>
            <p className="admin-hint">
              Die Freigaben aller Gruppen eines Kontos addieren sich. Im Chat schließt Schreiben Lesen ein, und „Allgemein“
              steht jedem aktiven Konto zum Lesen und Schreiben offen; Admins dürfen in jedem Raum lesen, schreiben und
              moderieren. In der Dateiablage schließt Hochladen Herunterladen ein; Admins haben in jeder Kategorie alle Rechte.
            </p>
            <p className="admin-links">
              <AppLink href="/admin/chat-rooms">Freigaben unter „Chaträume“ ändern</AppLink>
              <AppLink href="/admin/files">Freigaben unter „Dateiablage“ ändern</AppLink>
            </p>
            <GrantTable {...data} />
          </>
        )}
    </section>
  );
}

function GrantTable({ groups, columns }: Props) {
  return (
    <div className="table-scroll">
      <table className="data-table data-table-cards resource-grants">
        <caption className="visually-hidden">Freigaben je Gruppe</caption>
        <thead>
          <tr>
            <th scope="col">Gruppe</th>
            {columns.map((column) => <th scope="col" key={column.key}>{column.label}</th>)}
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
                    <td key={column.key} data-label={column.label}>
                      {grants.length === 0 ? <span className="resource-grants-none">Keine Freigaben</span> : (
                        <ul>
                          {grants.map((grant) => <li key={grant.id}>{grant.name}: {grant.rights}</li>)}
                        </ul>
                      )}
                    </td>
                  );
                })
                : columns.map((column) => (
                  <td key={column.key} data-label={column.label}><span className="resource-grants-none">Alle Rechte</span></td>
                ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

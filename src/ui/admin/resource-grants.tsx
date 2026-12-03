import { hasSwitchableGrants, type GroupRole } from '@/domain/group-protection';
import { Notice } from '@/ui/components/notice';

// One column per kind of resource whose access is granted per group; v0.3 adds file categories.
export type ResourceGrantColumn = {
  key: string;
  label: string;
  // By group ID; a group without an entry has no access to any resource of this kind.
  byGroup: ReadonlyMap<string, readonly { id: string; name: string; rights: string }[]>;
};

type Props = {
  groups: readonly { id: string; name: string; role: GroupRole }[];
  columns: readonly ResourceGrantColumn[];
};

// Read only: each grant is changed where its resource is managed.
export function ResourceGrants({ data }: { data: Props | null }) {
  return (
    <section className="panel" aria-labelledby="resource-grants-title">
      <div className="panel-heading">
        <h2 id="resource-grants-title">Raumfreigaben</h2>
      </div>
      <div className="panel-content">
        {data === null ? (
          <Notice kind="error">Die Raumfreigaben konnten nicht geladen werden. Lade die Seite erneut.</Notice>
        ) : (
          <>
            <p>
              Schreiben schließt Lesen ein, und die Freigaben aller Gruppen eines Kontos addieren sich. „Allgemein“ steht
              jedem aktiven Konto zum Lesen und Schreiben offen; Admins dürfen in jedem Raum lesen, schreiben und moderieren.
            </p>
            <p><a href="/admin/chat-rooms">Freigaben unter „Chaträume“ ändern</a></p>
            <GrantTable {...data} />
          </>
        )}
      </div>
    </section>
  );
}

function GrantTable({ groups, columns }: Props) {
  return (
    <div className="table-scroll">
      <table className="data-table data-table-cards resource-grants">
        <caption className="visually-hidden">Raumfreigaben je Gruppe</caption>
        <thead>
          <tr>
            <th scope="col">Gruppe</th>
            {columns.map((column) => <th scope="col" key={column.key}>{column.label}</th>)}
          </tr>
        </thead>
        <tbody>
          {groups.map((group) => (
            <tr key={group.id}>
              <th scope="row">{group.name}</th>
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
                : <td colSpan={columns.length}>Alle Rechte</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

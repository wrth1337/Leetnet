import { maximumPartyNameLength } from '@/domain/party-name';
import { Button, FormField } from '@/ui/components/form';

type DashboardGroup = {
  id: string;
  name: string;
  grantedActions: readonly string[];
};

const actionLabels = new Map([
  ['posts.publish', 'Beiträge veröffentlichen'],
  ['announcements.publish', 'Ankündigungen veröffentlichen'],
]);

export function AdminDashboard({ groups, partyName, partyStatus }: {
  groups: readonly DashboardGroup[] | null;
  partyName: string | null;
  partyStatus?: 'saved' | 'invalid' | 'failed';
}) {
  return (
    <main className="page-content admin-page" id="start" tabIndex={-1}>
      <h1>Verwaltung</h1>
      <section className="panel" id="party-settings" aria-labelledby="party-settings-title">
        <div className="panel-heading">
          <span className="panel-heading-mark" aria-hidden="true" />
          <h2 id="party-settings-title">Name der LAN-Party</h2>
        </div>
        <div className="panel-content">
          {partyStatus === 'saved' && partyName !== null && <p role="status">Der LAN-Name wurde gespeichert.</p>}
          {partyStatus === 'invalid' && <p id="party-name-error" role="alert">Gib einen LAN-Namen mit 1 bis 120 Zeichen ein; nur Leerzeichen reichen nicht.</p>}
          {partyStatus === 'failed' && <p id="party-name-error" role="alert">Der LAN-Name konnte nicht gespeichert werden. Versuche es erneut.</p>}
          {partyName === null ? (
            <p role="alert">Der LAN-Name konnte nicht geladen werden. Lade die Seite erneut.</p>
          ) : (
            <form action="/admin/party-name" method="post">
              <FormField id="party-name" name="partyName" label="LAN-Name" type="text" defaultValue={partyName}
                maxLength={maximumPartyNameLength} required aria-describedby={partyStatus === 'invalid' || partyStatus === 'failed' ? 'party-name-error' : undefined} />
              <Button type="submit">Speichern</Button>
            </form>
          )}
        </div>
      </section>
      <section className="panel" aria-labelledby="admin-groups-title">
        <div className="panel-heading">
          <span className="panel-heading-mark" aria-hidden="true" />
          <h2 id="admin-groups-title">Gruppen und Freigaben</h2>
        </div>
        <div className="panel-content">
          {groups === null ? (
            <p role="alert">Die Gruppen konnten nicht geladen werden. Lade die Seite erneut.</p>
          ) : groups.length === 0 ? (
            <p>Es sind keine Gruppen vorhanden.</p>
          ) : (
            <ul>
              {groups.map((group) => (
                <li key={group.id}>
                  <h3>{group.name}</h3>
                  {group.grantedActions.length > 0 ? (
                    <ul>
                      {group.grantedActions.map((action) => <li key={action}>{actionLabels.get(action) ?? action}</li>)}
                    </ul>
                  ) : (
                    <p>Keine Freigaben.</p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </main>
  );
}


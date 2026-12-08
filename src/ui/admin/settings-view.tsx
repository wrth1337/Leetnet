import type { FormFailureCode } from '@/domain/form-failure';
import { maximumPartyNameLength } from '@/domain/party-name';
import { Button } from '@/ui/components/button';
import { FormField } from '@/ui/components/form';
import { FormFailureNotice } from '@/ui/components/form-failure-notice';
import { Notice } from '@/ui/components/notice';
import { AdminHeader } from './admin-header';

// Further general settings join as additional <section className="admin-section"> blocks.
export function SettingsView({ partyName, partyStatus, failure }: {
  partyName: string | null;
  partyStatus?: 'saved' | 'invalid';
  failure?: FormFailureCode;
}) {
  return (
    <>
      <AdminHeader view="settings" />
      <section className="admin-section admin-form" id="party-settings" aria-labelledby="party-settings-title">
        <h2 id="party-settings-title">Name der LAN-Party</h2>
        {partyStatus === 'saved' && partyName !== null && <Notice kind="success">Der LAN-Name wurde gespeichert.</Notice>}
        {partyStatus === 'invalid' && <Notice kind="error" id="party-name-error">Gib einen LAN-Namen mit 1 bis 120 Zeichen ein; nur Leerzeichen reichen nicht.</Notice>}
        <FormFailureNotice code={failure} id="party-name-error" />
        {partyName === null ? (
          <Notice kind="error">Der LAN-Name konnte nicht geladen werden. Lade die Seite erneut.</Notice>
        ) : (
          <form action="/admin/api/party-name" method="post">
            <FormField id="party-name" name="partyName" label="LAN-Name" type="text" defaultValue={partyName}
              maxLength={maximumPartyNameLength} required aria-describedby={partyStatus === 'invalid' || failure ? 'party-name-error' : undefined} />
            <div className="admin-form-actions"><Button variant="primary" type="submit">Speichern</Button></div>
          </form>
        )}
      </section>
    </>
  );
}

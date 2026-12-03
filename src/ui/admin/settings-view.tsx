import type { FormFailureCode } from '@/domain/form-failure';
import { maximumPartyNameLength } from '@/domain/party-name';
import { Button, FormField } from '@/ui/components/form';
import { FormFailureNotice } from '@/ui/components/form-failure-notice';
import { Notice } from '@/ui/components/notice';

// Further general settings join as additional <section className="panel"> blocks.
export function SettingsView({ partyName, partyStatus, failure }: {
  partyName: string | null;
  partyStatus?: 'saved' | 'invalid';
  failure?: FormFailureCode;
}) {
  return (
    <section className="panel" id="party-settings" aria-labelledby="party-settings-title">
      <div className="panel-heading">
        <h2 id="party-settings-title">Name der LAN-Party</h2>
      </div>
      <div className="panel-content">
        {partyStatus === 'saved' && partyName !== null && <Notice kind="success">Der LAN-Name wurde gespeichert.</Notice>}
        {partyStatus === 'invalid' && <Notice kind="error" id="party-name-error">Gib einen LAN-Namen mit 1 bis 120 Zeichen ein; nur Leerzeichen reichen nicht.</Notice>}
        <FormFailureNotice code={failure} id="party-name-error" />
        {partyName === null ? (
          <Notice kind="error">Der LAN-Name konnte nicht geladen werden. Lade die Seite erneut.</Notice>
        ) : (
          <form action="/admin/api/party-name" method="post">
            <FormField id="party-name" name="partyName" label="LAN-Name" type="text" defaultValue={partyName}
              maxLength={maximumPartyNameLength} required aria-describedby={partyStatus === 'invalid' || failure ? 'party-name-error' : undefined} />
            <Button type="submit">Speichern</Button>
          </form>
        )}
      </div>
    </section>
  );
}

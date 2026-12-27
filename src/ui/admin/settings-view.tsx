import type { FeatureKey } from '@/domain/features';
import type { Texts } from '@/domain/i18n/texts';
import type { FormFailureCode } from '@/domain/form-failure';
import { maximumPartyNameLength } from '@/domain/party-name';
import { Button } from '@/ui/components/button';
import { FormField } from '@/ui/components/form';
import { FormFailureNotice } from '@/ui/components/form-failure-notice';
import { Notice } from '@/ui/components/notice';
import { logoAddress } from '@/domain/party-logo';
import { AdminHeader } from './admin-header';
import { FeatureSettings } from './feature-settings';
import { LogoUpload } from './logo-upload';
import { TimeZoneField } from './time-zone-field';

// Further general settings join as additional <section className="admin-section"> blocks.
export type LogoStatus = 'saved' | 'removed' | 'invalid' | 'too-large';

export function SettingsView({ texts, partyName, partyStatus, logoVersion, logoStatus, failure, enabledFeatures, timeZone, timeZones, zoneStatus }: {
  texts: Texts['admin']['settings'];
  partyName: string | null;
  // null: could not be loaded.
  enabledFeatures: FeatureKey[] | null;
  partyStatus?: 'saved' | 'invalid';
  // null: no logo.
  logoVersion: number | null;
  logoStatus?: LogoStatus;
  failure?: FormFailureCode;
  timeZone: string;
  timeZones: readonly string[];
  zoneStatus?: 'saved' | 'invalid';
}) {
  return (
    <>
      <AdminHeader view="settings" />
      <section className="admin-section admin-form" id="party-settings" aria-labelledby="party-settings-title">
        <h2 id="party-settings-title">{texts.partyName}</h2>
        {partyStatus === 'saved' && partyName !== null && <Notice kind="success">{texts.saved}</Notice>}
        {partyStatus === 'invalid' && <Notice kind="error" id="party-name-error">{texts.invalid}</Notice>}
        <FormFailureNotice code={failure} id="party-name-error" />
        {partyName === null ? (
          <Notice kind="error">{texts.loadFailed}</Notice>
        ) : (
          <form action="/admin/api/party-name" method="post">
            <FormField id="party-name" name="partyName" label={texts.partyNameLabel} type="text" defaultValue={partyName}
              maxLength={maximumPartyNameLength} required aria-describedby={partyStatus === 'invalid' || failure ? 'party-name-error' : undefined} />
            <div className="admin-form-actions"><Button variant="primary" type="submit">{texts.save}</Button></div>
          </form>
        )}
      </section>
      <section className="admin-section admin-form" id="party-logo" aria-labelledby="party-logo-title">
        <h2 id="party-logo-title">{texts.logo}</h2>
        {logoStatus === 'saved' && <Notice kind="success">{texts.logoSaved}</Notice>}
        {logoStatus === 'removed' && <Notice kind="success">{texts.logoRemoved}</Notice>}
        {logoStatus === 'invalid' && <Notice kind="error" id="logo-error">{texts.logoInvalid}</Notice>}
        {logoStatus === 'too-large' && <Notice kind="error" id="logo-error">{texts.logoTooLarge}</Notice>}
        {logoVersion === null
          ? <p className="form-help">{texts.logoNone}</p>
          : <img className="logo-preview" src={logoAddress(logoVersion)} alt={texts.logoCurrent} />}
        <LogoUpload texts={texts} replace={logoVersion !== null} invalid={logoStatus === 'invalid' || logoStatus === 'too-large'} />
        {logoVersion !== null && (
          <form action="/admin/api/party-logo/remove" method="post">
            <div className="admin-form-actions"><Button type="submit">{texts.logoRemove}</Button></div>
          </form>
        )}
      </section>
      <section className="admin-section admin-form" id="time-zone" aria-labelledby="time-zone-title">
        <h2 id="time-zone-title">{texts.timeZone}</h2>
        {zoneStatus === 'saved' && <Notice kind="success">{texts.timeZoneSaved}</Notice>}
        {zoneStatus === 'invalid' && <Notice kind="error">{texts.timeZoneInvalid}</Notice>}
        <form action="/admin/api/time-zone" method="post">
          <TimeZoneField label={texts.timeZoneLabel} help={texts.timeZoneHelp} current={timeZone} choices={timeZones} />
          <div className="admin-form-actions"><Button variant="primary" type="submit">{texts.save}</Button></div>
        </form>
      </section>
      {enabledFeatures === null ? (
        <Notice kind="error">{texts.featuresLoadFailed}</Notice>
      ) : <FeatureSettings enabledKeys={enabledFeatures} />}
    </>
  );
}

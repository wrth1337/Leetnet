import type { FeatureKey } from '@/domain/features';
import type { Texts } from '@/domain/i18n/texts';
import type { FormFailureCode } from '@/domain/form-failure';
import { maximumPartyNameLength } from '@/domain/party-name';
import { Button } from '@/ui/components/button';
import { FormField } from '@/ui/components/form';
import { FormFailureNotice } from '@/ui/components/form-failure-notice';
import { Notice } from '@/ui/components/notice';
import { AdminHeader } from './admin-header';
import { FeatureSettings } from './feature-settings';

// Further general settings join as additional <section className="admin-section"> blocks.
export function SettingsView({ texts, partyName, partyStatus, failure, enabledFeatures }: {
  texts: Texts['admin']['settings'];
  partyName: string | null;
  // null: could not be loaded.
  enabledFeatures: FeatureKey[] | null;
  partyStatus?: 'saved' | 'invalid';
  failure?: FormFailureCode;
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
      {enabledFeatures === null ? (
        <Notice kind="error">{texts.featuresLoadFailed}</Notice>
      ) : <FeatureSettings enabledKeys={enabledFeatures} />}
    </>
  );
}

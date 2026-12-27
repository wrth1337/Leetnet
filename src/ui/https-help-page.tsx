import { rootCertificatePath } from '@/domain/https';
import type { Language } from '@/domain/i18n/languages';
import { textsFor } from '@/domain/i18n/texts';
import { ButtonLink } from '@/ui/components/button';
import { Card } from '@/ui/components/card';
import { ViewHeader } from '@/ui/components/view-header';

export function HttpsHelpPage({ language }: { language: Language }) {
  const texts = textsFor(language).https;
  return (
    <main className="view" id="start" tabIndex={-1}>
      <ViewHeader title={texts.title} />
      <Card title={texts.warning.title} titleId="warning-title">
        <p>{texts.warning.text}</p>
      </Card>
      <Card title={texts.certificate.title} titleId="certificate-title">
        <p>{texts.certificate.text}</p>
        <p>
          <ButtonLink variant="primary" href={rootCertificatePath} fullLoad download>{texts.certificate.download}</ButtonLink>
        </p>
      </Card>
      {texts.devices.map((device, index) => (
        <Card key={device.name} title={device.name} titleId={`device-${index}`}>
          <ol>
            {device.steps.map((step) => <li key={step}>{step}</li>)}
          </ol>
        </Card>
      ))}
    </main>
  );
}

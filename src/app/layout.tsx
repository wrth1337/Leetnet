import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { readPartyName } from '@/server/party-name';
import { readTimeZone } from '@/server/time-zone';
import { readLogoVersion } from '@/server/party-logo';
import { readEnabledFeatures } from '@/server/features';
import { currentAccount } from '@/app/auth-http';
import { currentLanguage, currentTexts, storedLanguage } from '@/app/language-http';
import { enabledFeatures, isPartActive } from '@/domain/features';
import { defaultSkin } from '@/domain/skins';
import { logoAddress } from '@/domain/party-logo';
import { PartyLogoProvider } from '@/ui/party-logo';
import { UnreadChatsProvider } from '@/ui/chat/unread-chats';
import { ToastProvider } from '@/ui/components/toast';
import { FeaturesProvider } from '@/ui/features';
import { LanguageProvider } from '@/ui/i18n/language-provider';
import { NotificationToasts } from '@/ui/notifications/notification-toasts';
import { NotificationsProvider } from '@/ui/notifications/use-notifications';
import { RealtimeProvider } from '@/ui/realtime/connection';
import { PresenceProvider } from '@/ui/realtime/presence';
import { FeatureRefresh } from '@/ui/realtime/feature-refresh';
import { SignedOutToast } from '@/ui/realtime/signed-out-toast';
import '@/ui/skins/base/tokens.css';
import '@/ui/skins/base/shell.css';
import '@/ui/skins/base/forms.css';
import '@/ui/skins/base/components.css';
import '@/ui/skins/base/content.css';
import '@/ui/skins/base/home.css';
import '@/ui/skins/base/admin.css';
import '@/ui/skins/base/chat.css';
import '@/ui/skins/base/files.css';
import '@/ui/skins/base/notifications.css';
import '@/ui/skins/base/screen.css';
import '@/ui/skins/cs16.css';
import '@/ui/skins/catppuccin-mocha.css';
import '@/ui/skins/mmo.css';
import '@/ui/skins/rts.css';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const name = await readPartyName() ?? (await currentTexts()).common.unavailablePartyName;
  // The start page shows the name alone; every other page adds its own title in front.
  // The tab shows the logo; without one the default mark, from the same address.
  const logo = await readLogoVersion();
  return { title: { default: name, template: `%s – ${name}` }, icons: { icon: logoAddress(logo ?? 0) } };
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  // Signed-out visitors and an unavailable session get the default skin.
  const account = await currentAccount();
  const [partyName, logoVersion, timeZone] = await Promise.all([readPartyName(), readLogoVersion(), readTimeZone()]);
  const language = await currentLanguage();
  // Only decides what is offered. Pages and routes check for themselves and fail when this cannot be read.
  const enabled = account ? await readEnabledFeatures().catch((error: unknown) => {
    console.error('Could not read the switched-on areas:', error);
    return enabledFeatures([]);
  }) : enabledFeatures([]);
  return (
    <html lang={language} data-skin={account?.skin ?? defaultSkin} data-party-name={partyName ?? undefined} data-time-zone={timeZone}>
      {/* One live connection per tab that stays while navigating; signing in and out load the page anew.
          Signed out there is nothing to receive. */}
      <body>
        <PartyLogoProvider version={logoVersion}>
        <LanguageProvider language={language} stored={await storedLanguage()}>
          {account ? (
            <RealtimeProvider>
              <FeatureRefresh />
              <PresenceProvider>
              <FeaturesProvider enabled={[...enabled]}>
                <NotificationsProvider>
                  <UnreadChatsProvider ownId={account.id}>
                    <ToastProvider notices={<>
                      <SignedOutToast />
                      {isPartActive('notifications', enabled) && <NotificationToasts accountId={account.id} />}
                    </>}>
                      {children}
                    </ToastProvider>
                  </UnreadChatsProvider>
                </NotificationsProvider>
              </FeaturesProvider>
              </PresenceProvider>
            </RealtimeProvider>
          ) : <ToastProvider>{children}</ToastProvider>}
        </LanguageProvider>
        </PartyLogoProvider>
      </body>
    </html>
  );
}

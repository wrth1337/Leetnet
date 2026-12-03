import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { readPartyName } from '@/server/party-name';
import { currentAccount } from '@/app/auth-http';
import { defaultSkin } from '@/domain/skins';
import { unavailablePartyName } from '@/domain/party-name';
import '@/ui/skins/base/shell.css';
import '@/ui/skins/base/forms.css';
import '@/ui/skins/base/content.css';
import '@/ui/skins/base/admin.css';
import '@/ui/skins/base/chat.css';
import '@/ui/skins/cs16.css';
import '@/ui/skins/catppuccin-mocha.css';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const name = await readPartyName() ?? unavailablePartyName;
  // The start page shows the name alone; every other page adds its own title in front.
  return { title: { default: name, template: `%s – ${name}` } };
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  // Signed-out visitors and an unavailable session get the default skin.
  const account = await currentAccount();
  const partyName = await readPartyName();
  return (
    <html lang="de" data-skin={account?.skin ?? defaultSkin} data-party-name={partyName ?? undefined}>
      <body>{children}</body>
    </html>
  );
}

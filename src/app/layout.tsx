import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { readPartyName } from '@/server/party-name';
import '@/ui/skins/cs16.css';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return { title: await readPartyName() ?? 'LAN-Name nicht verfügbar' };
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="de">
      <body>{children}</body>
    </html>
  );
}

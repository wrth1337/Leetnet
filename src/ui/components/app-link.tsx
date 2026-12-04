'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { ComponentProps } from 'react';
import { holdNavigation } from './leave-guard';

// Every link to a view of the app: it changes the page without loading it anew, so running uploads and the live
// connection stay. Downloads and other addresses that are no view stay plain <a> elements.
export function AppLink({ href, ...linkProps }: Omit<ComponentProps<typeof Link>, 'href' | 'onNavigate'> & { href: string }) {
  const router = useRouter();
  return (
    <Link href={href} {...linkProps}
      onNavigate={(event) => { if (holdNavigation(() => router.push(href))) event.preventDefault(); }} />
  );
}

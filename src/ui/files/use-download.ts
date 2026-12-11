'use client';

import { useCallback, type MouseEvent } from 'react';
import { tooManyDownloadsMessage } from '@/domain/download-control';
import { useShowToast } from '@/ui/components/toast';
import { useLanguage } from '@/ui/i18n/language-provider';

// Click handler for a download link. It asks first whether the account has a place left, so that the browser
// does not start a download that is refused. Opening the link in another way leaves it to the server.
export function useDownload() {
  const showToast = useShowToast();
  const language = useLanguage();
  return useCallback((event: MouseEvent<HTMLAnchorElement>) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const href = event.currentTarget.getAttribute('href')!;
    void (async () => {
      try {
        const response = await fetch(`${href}/download-slot`, { cache: 'no-store' });
        if (response.ok) {
          const slot = await response.json() as { ready: boolean; maxPerAccount: number };
          if (!slot.ready) return showToast('error', tooManyDownloadsMessage(language, slot.maxPerAccount));
        }
      } catch {
        // Without an answer the download itself shows what is wrong.
      }
      window.location.assign(href);
    })();
  }, [showToast, language]);
}

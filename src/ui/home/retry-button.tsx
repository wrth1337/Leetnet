'use client';

import { useRouter } from 'next/navigation';
import { useTexts } from '@/ui/i18n/language-provider';
import { Button } from '@/ui/components/button';

// Loads the page again without a full reload; the other sections stay as they are.
export function RetryButton() {
  const router = useRouter();
  const texts = useTexts().home;
  return <Button type="button" onClick={() => router.refresh()}>{texts.retry}</Button>;
}

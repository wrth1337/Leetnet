'use client';

import { useRouter } from 'next/navigation';
import { Button } from '@/ui/components/button';

// Loads the page again without a full reload; the other sections stay as they are.
export function RetryButton() {
  const router = useRouter();
  return <Button type="button" onClick={() => router.refresh()}>Erneut versuchen</Button>;
}

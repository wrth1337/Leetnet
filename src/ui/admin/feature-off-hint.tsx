'use client';

import type { FeatureKey } from '@/domain/features';
import { AppLink } from '@/ui/components/app-link';
import { Notice } from '@/ui/components/notice';
import { useTexts } from '@/ui/i18n/language-provider';

// Above an admin view of a switched-off area: the data is still there to look at, changes are refused.
export function FeatureOffHint({ feature }: { feature: FeatureKey }) {
  const texts = useTexts().features;
  return (
    <Notice kind="info" className="feature-off-hint">
      {texts.adminHint(texts.items[feature].name)}{' '}
      <AppLink href="/admin/settings#feature-settings">{texts.switchOn}</AppLink>
    </Notice>
  );
}

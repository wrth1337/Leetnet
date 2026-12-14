'use client';

import { useTexts } from '@/ui/i18n/language-provider';
import { Badge } from './badge';

// Next to the name of an account of the admin group, so that nobody passes for an admin by their name alone.
export function AdminBadge() {
  return <Badge tone="danger">{useTexts().common.adminBadge}</Badge>;
}

'use client';

import { useTexts } from '@/ui/i18n/language-provider';
import { PersonLink } from './person-link';

// A mentioned account inside a text: the current nickname with an @, as a link to the profile. A mention of the
// signed-in account (`own`) stands out more, and a screen reader hears that it is meant for them.
export function Mention({ id, own, nickname }: { id: string; own?: boolean; nickname: string }) {
  const texts = useTexts().common;
  return (
    <span className="mention" data-own={own || undefined}>
      <PersonLink id={id}>@<bdi>{nickname}</bdi>{own && <span className="visually-hidden"> ({texts.mentionsYou})</span>}</PersonLink>
    </span>
  );
}

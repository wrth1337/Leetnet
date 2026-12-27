'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { chatAddress } from '@/domain/chat-targets';
import { Skeleton } from '@/ui/components/skeleton';
import { useTexts } from '@/ui/i18n/language-provider';
import { useChats } from './chat-list-context';
import { readLastRoom } from './last-room';

// Matches the breakpoint of skins/base/chat.css, below which /chat shows only the list.
const narrowScreen = '(max-width: 800px)';

// /chat next to the list: leads to the room opened last, otherwise to `systemRoomId`. So the shown room has its
// own address, and choosing it in the list does not build the view anew. Narrow screens stay on the list.
export function OpenLastRoom({ ownId, systemRoomId }: { ownId: string; systemRoomId: string }) {
  const texts = useTexts().chat.conversation;
  const router = useRouter();
  const { chats } = useChats();

  useEffect(() => {
    const narrow = window.matchMedia(narrowScreen);
    const open = () => {
      if (narrow.matches) return;
      const last = readLastRoom(ownId);
      // A deleted or no longer readable room is not listed.
      const listed = chats.some((entry) => entry.kind === 'room' && entry.id === last);
      router.replace(chatAddress({ kind: 'room', id: listed ? last! : systemRoomId }));
    };
    open();
    narrow.addEventListener('change', open);
    return () => narrow.removeEventListener('change', open);
  }, [chats, ownId, systemRoomId, router]);

  return (
    <section className="chat-conversation" aria-label={texts.label} data-narrow-view="list">
      <Skeleton rows={6} className="chat-skeleton" label={texts.loading} />
    </section>
  );
}

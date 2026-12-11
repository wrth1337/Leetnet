'use client';

import type { ChatListEntry } from '@/domain/chat-list';
import { useTexts } from '@/ui/i18n/language-provider';
import { ButtonLink } from '@/ui/components/button';
import { EmptyState } from '@/ui/components/empty-state';
import { ForwardIcon } from '@/ui/icons';
import { HomeSection } from './home-section';
import { UnreadChatList } from './unread-chat-list';

// `chats` null: loading failed.
export function ChatSection({ chats, ownId }: { chats: { entry: ChatListEntry; count: number }[] | null; ownId: string }) {
  const texts = useTexts().chat.home;
  return (
    <HomeSection id="home-chats" title={texts.title}
      actions={<ButtonLink variant="ghost" size="sm" href="/chat">{texts.all}<ForwardIcon /></ButtonLink>}
      failure={chats ? null : texts.loadFailed}>
      {chats?.length === 0 && <EmptyState kind="done" compact title={texts.allRead}>{texts.allReadHint}</EmptyState>}
      {chats && chats.length > 0 && <UnreadChatList chats={chats} ownId={ownId} labelledBy="home-chats" />}
    </HomeSection>
  );
}

import type { ChatMessage } from '@/domain/chat-messages';
import { initialsOf } from '@/domain/initials';
import { isAdmin } from '@/domain/permissions';
import type { SessionAccount } from '@/server/accounts/sessions';

// The signed-in account as a sender, for its own messages that are not stored yet.
export const ownSender = (account: SessionAccount): ChatMessage['sender'] => ({
  id: account.id, nickname: account.nickname, isAdmin: isAdmin(account),
  initials: initialsOf(account.firstName, account.lastName, account.nickname),
});

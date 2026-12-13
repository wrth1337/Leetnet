// How client and server name a chat. A direct conversation is named by the partner's account,
// so it can be addressed before it exists.
export type ChatTargetRef = { kind: 'room'; id: string } | { kind: 'direct'; accountId: string };

export const chatAddress = (target: ChatTargetRef) =>
  target.kind === 'room' ? `/chat/rooms/${target.id}` : `/chat/direct/${target.accountId}`;

// A person as the person search, the chat list and the conversation head show them.
export type ChatPerson = { id: string; nickname: string; firstName: string; lastName: string; initials: string; isAdmin: boolean };

// The person search also says where someone sits.
export type SearchedPerson = ChatPerson & { seat: string | null };

export const fullName = ({ firstName, lastName }: { firstName: string; lastName: string }) =>
  `${firstName} ${lastName}`.trim();

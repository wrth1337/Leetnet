import { isAdmin } from './permissions';

// Ordered from least to most; each level includes the ones before it.
const accessLevels = ['none', 'read', 'write', 'moderate'] as const;

export type ChatAccess = (typeof accessLevels)[number];
export type ChatAction = Exclude<ChatAccess, 'none'>;

type Id = string | number;

type ChatActor = {
  id: Id;
  // A live connection may still hold an account that was deactivated meanwhile.
  active: boolean;
  groups: readonly { id: Id; isAdminGroup: boolean }[];
};

export type ChatTarget =
  | { kind: 'room'; isSystem: boolean; grants: readonly { groupId: Id; access: 'read' | 'write' }[] }
  | { kind: 'direct'; participantIds: readonly [Id, Id] };

// The single decision on what an account may do in a room or direct conversation.
export function chatAccess(actor: ChatActor | null | undefined, chat: ChatTarget): ChatAccess {
  if (!actor?.active) return 'none';

  // Only the two participants open a direct conversation; admin status grants nothing here,
  // and nobody moderates a direct conversation. A deactivated partner does not close an existing conversation;
  // whether a new one may start with such a partner is decided when it is started. There is no conversation
  // with oneself.
  if (chat.kind === 'direct') {
    const [first, second] = chat.participantIds.map(String);
    if (first === second) return 'none';
    return first === String(actor.id) || second === String(actor.id) ? 'write' : 'none';
  }

  if (isAdmin(actor)) return 'moderate';
  // The system room "Allgemein" is open to every active account regardless of groups.
  if (chat.isSystem) return 'write';

  const groupIds = new Set(actor.groups.map((group) => String(group.id)));
  const granted = chat.grants.filter((grant) => groupIds.has(String(grant.groupId)));
  if (granted.some((grant) => grant.access === 'write')) return 'write';
  return granted.length > 0 ? 'read' : 'none';
}

export function canAccessChat(actor: ChatActor | null | undefined, chat: ChatTarget, action: ChatAction): boolean {
  return accessLevels.indexOf(chatAccess(actor, chat)) >= accessLevels.indexOf(action);
}

// What an account may do in the conversation with one person. A new conversation needs an active partner;
// an existing one with a deactivated partner can still be read, but not continued.
export function partnerChatAccess(
  actor: ChatActor, partner: { id: Id; active: boolean }, started: boolean,
): 'none' | 'read' | 'write' {
  const access = chatAccess(actor, { kind: 'direct', participantIds: [actor.id, partner.id] });
  if (access === 'none' || partner.active) return access === 'none' ? 'none' : 'write';
  return started ? 'read' : 'none';
}

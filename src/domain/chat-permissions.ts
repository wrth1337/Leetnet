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
  // `joinedAt`: since when the account is a member, ISO 8601 in UTC. Only needed for readableSince().
  groups: readonly { id: Id; isAdminGroup: boolean; joinedAt?: string }[];
};

export type ChatTarget =
  | { kind: 'room'; isSystem: boolean; grants: readonly { groupId: Id; access: 'read' | 'write'; grantedAt?: string }[] }
  | { kind: 'direct'; participantIds: readonly [Id, Id] };

// One way an account currently has into a chat. `since`: when that way opened; null: it was never closed.
type AccessPath = { access: ChatAction; since: string | null };

const later = (first: string | undefined, second: string | undefined) =>
  [first, second].reduce<string | null>((latest, time) => time && (!latest || time > latest) ? time : latest, null);

// The single decision on who gets into a room or direct conversation, and how.
function accessPaths(actor: ChatActor | null | undefined, chat: ChatTarget): AccessPath[] {
  if (!actor?.active) return [];

  // Only the two participants open a direct conversation; admin status grants nothing here,
  // and nobody moderates a direct conversation. A deactivated partner does not close an existing conversation;
  // whether a new one may start with such a partner is decided when it is started. There is no conversation
  // with oneself.
  if (chat.kind === 'direct') {
    const [first, second] = chat.participantIds.map(String);
    if (first === second) return [];
    return first === String(actor.id) || second === String(actor.id) ? [{ access: 'write', since: null }] : [];
  }

  const paths: AccessPath[] = [];
  if (isAdmin(actor)) {
    paths.push(...actor.groups.filter((group) => group.isAdminGroup)
      .map((group): AccessPath => ({ access: 'moderate', since: group.joinedAt ?? null })));
  }
  // The system room "Allgemein" is open to every active account regardless of groups.
  if (chat.isSystem) return [...paths, { access: 'write', since: null }];

  const memberships = new Map(actor.groups.map((group) => [String(group.id), group.joinedAt]));
  for (const { groupId, access, grantedAt } of chat.grants) {
    if (!memberships.has(String(groupId))) continue;
    paths.push({ access, since: later(memberships.get(String(groupId)), grantedAt) });
  }
  return paths;
}

// What an account may do in a room or direct conversation: the most any of its ways in allows.
export function chatAccess(actor: ChatActor | null | undefined, chat: ChatTarget): ChatAccess {
  return accessPaths(actor, chat).reduce<ChatAccess>(
    (most, { access }) => accessLevels.indexOf(access) > accessLevels.indexOf(most) ? access : most, 'none');
}

// Since when the account may read a chat it has access to, going by the ways in it has now: the earliest of them.
// null: without such a bound. Messages up to then are history, not unread. Rights that ended are not remembered:
// if the older of two ways goes, the younger one decides, and a deactivated account keeps its memberships.
export function readableSince(actor: ChatActor, chat: ChatTarget): string | null {
  const [first, ...others] = accessPaths(actor, chat).map((path) => path.since);
  return others.reduce<string | null>(
    (earliest, since) => earliest === null || since === null ? null : since < earliest ? since : earliest, first ?? null);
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

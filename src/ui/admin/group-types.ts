import type { GroupColor } from '@/domain/group-colors';
import type { GroupRole } from '@/domain/group-protection';

export type Member = { id: string; nickname: string; firstName: string; lastName: string; isBuiltInAdmin: boolean };
export type Group = { id: string; name: string; color: GroupColor; grantedActions: readonly string[]; members: readonly Member[]; role: GroupRole; soleReaderOf: readonly string[]; soleAudienceOf: readonly string[] };
export type Candidate = Member & { status: 'active' | 'disabled' };
export type Message = { kind: 'ok' | 'error'; text: string };

export const overviewHref = '/admin/permissions';
export const groupsHref = '/admin/permissions/groups';

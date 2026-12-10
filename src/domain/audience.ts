// Content that is open to everyone or restricted to some groups: pages ("readable by") and announcements
// ("visible to").
import { isEntityId } from './entity-id';
import { isAdmin } from './permissions';

export type GroupViewer = { id: number | string; groups: readonly { id: number | string; isAdminGroup: boolean }[] };

export type AudienceFilter = { all: true } | { all: false; accountId: string; groupIds: string[] };

// Admins see everything; everyone else sees something as its author, or when it is open or restricted to one of their
// groups.
export function audienceFilter(viewer: GroupViewer): AudienceFilter {
  if (isAdmin(viewer)) return { all: true };
  return { all: false, accountId: String(viewer.id), groupIds: viewer.groups.map((group) => String(group.id)) };
}

export type AudienceProblem = 'invalid-audience' | 'no-groups' | 'unknown-group';

// The choice of a form. Undefined leaves it unchanged, an empty list opens the content to everyone.
export function audienceInput(mode: unknown, groupIds: readonly unknown[]): string[] | undefined | AudienceProblem {
  if (mode === undefined || mode === null) return undefined;
  if (mode === 'all') return [];
  if (mode !== 'groups') return 'invalid-audience';
  if (groupIds.length === 0) return 'no-groups';
  if (!groupIds.every(isEntityId)) return 'unknown-group';
  return [...new Set(groupIds as string[])];
}

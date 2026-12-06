// The access one group can have to one file category; 'upload' includes 'download'.
import type { CategoryAccess } from './file-permissions';
import type { GroupColor } from './group-colors';

export const categoryAccessLevels: readonly { key: CategoryAccess; label: string }[] = [
  { key: 'none', label: 'Kein Zugriff' },
  { key: 'download', label: 'Herunterladen' },
  { key: 'upload', label: 'Hoch- und herunterladen' },
];

export const isCategoryAccess = (value: unknown): value is CategoryAccess =>
  categoryAccessLevels.some((level) => level.key === value);

export const categoryAccessLabel = (access: CategoryAccess) => categoryAccessLevels.find((level) => level.key === access)!.label;

type GrantedCategory = {
  id: string;
  name: string;
  grants: readonly { groupId: string; access: Exclude<CategoryAccess, 'none'> }[];
};

// The categories one group has a grant for, in the order of `categories`.
export function categoryGrantsOfGroup(categories: readonly GrantedCategory[], groupId: string) {
  return categories.flatMap(({ id, name, grants }) => {
    const access = grants.find((grant) => grant.groupId === groupId)?.access;
    return access ? [{ id, name, access }] : [];
  });
}

type Grants = GrantedCategory['grants'];

// The groups whose access to a file changes when it moves from a category with `from` to one with `to`.
export function categoryGrantChanges(
  groups: readonly { id: string; name: string; color: GroupColor }[], from: Grants, to: Grants,
) {
  const levelOf = (grants: Grants, groupId: string): CategoryAccess =>
    grants.find((grant) => grant.groupId === groupId)?.access ?? 'none';
  return groups.flatMap(({ id, name, color }) => {
    const change = { groupId: id, group: name, color, from: levelOf(from, id), to: levelOf(to, id) };
    return change.from === change.to ? [] : [change];
  });
}

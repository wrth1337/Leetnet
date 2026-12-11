// The access one group can have to one file category; 'upload' includes 'download'.
import type { Language } from './i18n/languages';
import { textsFor } from './i18n/texts';
import type { CategoryAccess } from './file-permissions';
import type { GroupColor } from './group-colors';

export const categoryAccessKeys: readonly CategoryAccess[] = ['none', 'download', 'upload'];

export const isCategoryAccess = (value: unknown): value is CategoryAccess => categoryAccessKeys.includes(value as CategoryAccess);

export const categoryAccessLabel = (language: Language, access: CategoryAccess) => textsFor(language).files.access[access];

export const categoryAccessLevels = (language: Language) =>
  categoryAccessKeys.map((key) => ({ key, label: categoryAccessLabel(language, key) }));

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

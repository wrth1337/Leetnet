import { isAdmin } from './permissions';

// Ordered from least to most; 'upload' includes 'download'. Admins hold the highest level everywhere.
const accessLevels = ['none', 'download', 'upload'] as const;

export type CategoryAccess = (typeof accessLevels)[number];

// Whoever may download from a category sees it.
const requiredLevel = { view: 'download', download: 'download', upload: 'upload' } as const;

export type CategoryAction = keyof typeof requiredLevel;

type Id = string | number;

type FileActor = {
  id: Id;
  // A live connection or a running transfer may still hold an account that was deactivated meanwhile.
  active: boolean;
  groups: readonly { id: Id; isAdminGroup: boolean }[];
};

type CategoryGrants = readonly { groupId: Id; access: Exclude<CategoryAccess, 'none'> }[];

// The single decision on what an account may do in a category. Files have no grants of their own, so this
// also decides on every file in it.
export function categoryAccess(actor: FileActor | null | undefined, grants: CategoryGrants): CategoryAccess {
  if (!actor?.active) return 'none';
  if (isAdmin(actor)) return 'upload';

  const groupIds = new Set(actor.groups.map((group) => String(group.id)));
  const granted = grants.filter((grant) => groupIds.has(String(grant.groupId)));
  if (granted.some((grant) => grant.access === 'upload')) return 'upload';
  return granted.length > 0 ? 'download' : 'none';
}

export function canAccessCategory(
  actor: FileActor | null | undefined, grants: CategoryGrants, action: CategoryAction,
): boolean {
  return accessLevels.indexOf(categoryAccess(actor, grants)) >= accessLevels.indexOf(requiredLevel[action]);
}

// Renaming and deleting a file. The uploader keeps both as long as they see the category, also without the
// upload right; admins may change every file. `grants` are those of the file's category.
export function canChangeFile(
  actor: FileActor | null | undefined, file: { uploaderId: Id }, grants: CategoryGrants,
): boolean {
  if (!actor || !canAccessCategory(actor, grants, 'view')) return false;
  return isAdmin(actor) || String(file.uploaderId) === String(actor.id);
}

// Moving changes who may download a file, so it is the admins' alone, also for the uploader.
export const canMoveFile = (actor: FileActor | null | undefined) => !!actor?.active && isAdmin(actor);

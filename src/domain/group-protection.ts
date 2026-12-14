// The two default groups ("Participants" and "Admin") are referenced by the installation; every other group is custom.
export type GroupRole = 'participants' | 'admin' | 'custom';

// The admin group keeps its name; its identity is what makes an account an admin.
export const canRenameGroup = (role: GroupRole) => role !== 'admin';

// Default groups stay for good, so the installation always has its two groups.
export const canDeleteGroup = (role: GroupRole) => role === 'custom';

// Every participant stays in the default group, so rights built on it keep working.
export const canLeaveGroup = (role: GroupRole) => role !== 'participants';

// "All permissions" instead of single grants: the admin group holds every right implicitly.
export const hasSwitchableGrants = (role: GroupRole) => role !== 'admin';

// The built-in admin account stays in the admin group for good; the server rejects removing it as well.
export const canRemoveMember = (role: GroupRole, member: { isBuiltInAdmin: boolean }) =>
  canLeaveGroup(role) && !(role === 'admin' && member.isBuiltInAdmin);

// Disabled accounts get no new groups until they are reactivated; the server rejects adding them as well.
export const canAddMember = (account: { status: 'active' | 'disabled' }) => account.status === 'active';

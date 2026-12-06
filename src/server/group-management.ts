import 'server-only';
import type { PoolClient } from 'pg';
import { isGrantableAction } from '@/domain/group-actions';
import { defaultGroupColor, isGroupColor, type GroupColor } from '@/domain/group-colors';
import { normalizeGroupName } from '@/domain/group-name';
import { canDeleteGroup, canLeaveGroup, canRenameGroup, hasSwitchableGrants, type GroupRole } from '@/domain/group-protection';
import { adminDashboardAction, canPerformGlobalAction } from '@/domain/permissions';
import { isBuiltInAdmin } from './accounts/settings';
import { getDatabasePool, inTransaction } from './database';
import { recheckDownloads } from './files/download';
import { isAdminGroupSql } from './groups';
import { publishToAccount } from './realtime/hub';
import { refreshRoomChannels } from './realtime/refresh';

type Admin = Parameters<typeof canPerformGlobalAction>[0];

// Group memberships decide which rooms an account reads and which file categories it sees, including every one
// through the admin group. Open connections and downloads follow first; then the clients reload their lists.
async function groupRightsChanged(accountIds: string[]) {
  if (accountIds.length === 0) return;
  await refreshRoomChannels(accountIds);
  await recheckDownloads();
  for (const accountId of accountIds) publishToAccount(accountId, 'chat:rooms', {});
  for (const accountId of accountIds) publishToAccount(accountId, 'files:changed', {});
}

export type GroupMember = { id: string; nickname: string; firstName: string; lastName: string; isBuiltInAdmin: boolean };
export type ManagedGroup = {
  id: string;
  name: string;
  color: GroupColor;
  grantedActions: string[];
  members: GroupMember[];
  role: GroupRole;
};

const selectGroupRole = `
  CASE WHEN EXISTS (SELECT 1 FROM installation i WHERE i.participant_group_id = g.id) THEN 'participants'
       WHEN ${isAdminGroupSql('g.id')} THEN 'admin'
       ELSE 'custom' END`;

export async function listManagedGroups(): Promise<ManagedGroup[]> {
  const { rows } = await getDatabasePool().query<ManagedGroup>(
    `SELECT g.id::text AS id, g.name, g.color,
            ARRAY(SELECT action_key FROM group_grants WHERE group_id = g.id ORDER BY action_key) AS "grantedActions",
            COALESCE((
              SELECT json_agg(json_build_object(
                       'id', a.id::text, 'nickname', a.nickname, 'firstName', a.first_name, 'lastName', a.last_name,
                       'isBuiltInAdmin', EXISTS (SELECT 1 FROM installation i WHERE i.initial_admin_id = a.id))
                     ORDER BY lower(a.nickname), a.id)
              FROM group_memberships m JOIN accounts a ON a.id = m.account_id
              WHERE m.group_id = g.id
            ), '[]'::json) AS members,
            ${selectGroupRole} AS role
     FROM groups g ORDER BY lower(g.name), g.id`,
  );
  return rows;
}

// Without a colour the group starts neutral.
export async function createGroup(
  account: Admin, nameInput: unknown, colorInput: unknown = defaultGroupColor,
): Promise<'forbidden' | 'invalid' | 'invalid-color' | 'duplicate' | { id: string }> {
  if (!canPerformGlobalAction(account, adminDashboardAction)) return 'forbidden';
  const name = normalizeGroupName(nameInput);
  if (name === null) return 'invalid';
  if (!isGroupColor(colorInput)) return 'invalid-color';
  try {
    const { rows: [created] } = await getDatabasePool().query<{ id: string }>(
      'INSERT INTO groups (name, color) VALUES ($1, $2) RETURNING id::text AS id', [name, colorInput],
    );
    return { id: created!.id };
  } catch (error) {
    if ((error as { code?: string }).code === '23505') return 'duplicate';
    throw error;
  }
}

// Locks the group row so concurrent changes to one group are applied one after the other.
async function lockGroup(client: PoolClient, groupId: string) {
  const { rows: [group] } = await client.query<{ role: GroupRole }>(
    `SELECT ${selectGroupRole} AS role FROM groups g WHERE g.id = $1 FOR UPDATE`,
    [groupId],
  );
  return group ?? null;
}

export async function addGroupMember(
  account: Admin, groupId: string, accountId: string,
): Promise<'forbidden' | 'not-found' | 'saved'> {
  if (!canPerformGlobalAction(account, adminDashboardAction)) return 'forbidden';
  const result = await inTransaction(async (client) => {
    if (!(await lockGroup(client, groupId))) return 'not-found' as const;
    // Disabled accounts get no new groups.
    const { rowCount } = await client.query(
      `INSERT INTO group_memberships (account_id, group_id)
       SELECT id, $2 FROM accounts WHERE id = $1 AND status = 'active'
       ON CONFLICT DO NOTHING`,
      [accountId, groupId],
    );
    if (rowCount === 1) return 'added' as const;
    const { rowCount: existing } = await client.query(
      'SELECT 1 FROM group_memberships WHERE account_id = $1 AND group_id = $2', [accountId, groupId],
    );
    return existing === 1 ? 'saved' as const : 'not-found' as const;
  });
  if (result === 'added') await groupRightsChanged([accountId]);
  return result === 'added' ? 'saved' : result;
}

export async function removeGroupMember(
  account: Admin, groupId: string, accountId: string,
): Promise<'forbidden' | 'not-found' | 'default-group' | 'built-in-admin' | 'saved'> {
  if (!canPerformGlobalAction(account, adminDashboardAction)) return 'forbidden';
  const result = await inTransaction(async (client) => {
    const group = await lockGroup(client, groupId);
    if (!group) return 'not-found' as const;
    // Every participant stays in the default group, so group rights built on it keep working.
    if (!canLeaveGroup(group.role)) return 'default-group' as const;
    // The built-in admin always stays an admin; a foreign key in the installation enforces the same rule.
    if (group.role === 'admin' && await isBuiltInAdmin(accountId, client)) return 'built-in-admin' as const;
    const { rowCount } = await client.query(
      'DELETE FROM group_memberships WHERE account_id = $1 AND group_id = $2', [accountId, groupId],
    );
    return rowCount === 1 ? 'removed' as const : 'saved' as const;
  });
  if (result === 'removed') await groupRightsChanged([accountId]);
  return result === 'removed' ? 'saved' : result;
}

export async function setGroupGrant(
  account: Admin, groupId: string, action: unknown, granted: boolean,
): Promise<'forbidden' | 'invalid' | 'not-found' | 'admin-group' | 'saved'> {
  if (!canPerformGlobalAction(account, adminDashboardAction)) return 'forbidden';
  if (!isGrantableAction(action)) return 'invalid';
  return inTransaction(async (client) => {
    const group = await lockGroup(client, groupId);
    if (!group) return 'not-found';
    // The admin group holds every right implicitly; single grants would suggest otherwise.
    if (!hasSwitchableGrants(group.role)) return 'admin-group';
    if (granted) {
      await client.query(
        'INSERT INTO group_grants (group_id, action_key) VALUES ($1, $2) ON CONFLICT DO NOTHING', [groupId, action],
      );
    } else {
      await client.query('DELETE FROM group_grants WHERE group_id = $1 AND action_key = $2', [groupId, action]);
    }
    return 'saved';
  });
}

// Every group may be recoloured, the default groups too: a colour grants nothing.
export async function setGroupColor(
  account: Admin, groupId: string, color: unknown,
): Promise<'forbidden' | 'invalid-color' | 'not-found' | 'saved'> {
  if (!canPerformGlobalAction(account, adminDashboardAction)) return 'forbidden';
  if (!isGroupColor(color)) return 'invalid-color';
  const { rowCount } = await getDatabasePool().query('UPDATE groups SET color = $2 WHERE id = $1', [groupId, color]);
  return rowCount === 1 ? 'saved' : 'not-found';
}

export async function renameGroup(
  account: Admin, groupId: string, nameInput: unknown,
): Promise<'forbidden' | 'invalid' | 'not-found' | 'admin-group' | 'duplicate' | 'saved'> {
  if (!canPerformGlobalAction(account, adminDashboardAction)) return 'forbidden';
  const name = normalizeGroupName(nameInput);
  if (name === null) return 'invalid';
  try {
    return await inTransaction(async (client) => {
      const group = await lockGroup(client, groupId);
      if (!group) return 'not-found';
      if (!canRenameGroup(group.role)) return 'admin-group';
      await client.query('UPDATE groups SET name = $2 WHERE id = $1', [groupId, name]);
      return 'saved';
    });
  } catch (error) {
    // The unique index on lower(name) decides concurrent and case-insensitive clashes.
    if ((error as { code?: string }).code === '23505') return 'duplicate';
    throw error;
  }
}

// Memberships and grants go with the group in one transaction (chat room grants by cascade); the accounts stay. The next request
// of every former member reads the reduced rights, and their open connections follow right away.
export async function deleteGroup(
  account: Admin, groupId: string,
): Promise<'forbidden' | 'not-found' | 'default-group' | { removedMembers: number }> {
  if (!canPerformGlobalAction(account, adminDashboardAction)) return 'forbidden';
  const result = await inTransaction(async (client) => {
    const group = await lockGroup(client, groupId);
    if (!group) return 'not-found' as const;
    if (!canDeleteGroup(group.role)) return 'default-group' as const;
    await client.query('DELETE FROM group_grants WHERE group_id = $1', [groupId]);
    const { rows: members } = await client.query<{ accountId: string }>(
      'DELETE FROM group_memberships WHERE group_id = $1 RETURNING account_id::text AS "accountId"', [groupId],
    );
    await client.query('DELETE FROM groups WHERE id = $1', [groupId]);
    return members.map(({ accountId }) => accountId);
  });
  if (typeof result === 'string') return result;
  await groupRightsChanged(result);
  return { removedMembers: result.length };
}

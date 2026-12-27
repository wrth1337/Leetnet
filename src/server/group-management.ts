import 'server-only';
import type { PoolClient } from 'pg';
import { isGrantableAction, featureOfAction } from '@/domain/group-actions';
import { defaultGroupColor, isGroupColor, type GroupColor } from '@/domain/group-colors';
import { isReservedGroupName, labelGroups, normalizeGroupName, type DefaultGroupName } from '@/domain/group-name';
import type { Language } from '@/domain/i18n/languages';
import { canDeleteGroup, canLeaveGroup, canRenameGroup, hasSwitchableGrants, type GroupRole } from '@/domain/group-protection';
import { adminDashboardAction, canPerformGlobalAction } from '@/domain/permissions';
import { manageScheduleAction } from '@/domain/schedule';
import { manageTournamentsAction } from '@/domain/tournaments';
import { recordAdminEvent } from './admin-events';
import { isBuiltInAdmin } from './accounts/settings';
import { isFeatureEnabled } from './features';
import { getDatabasePool, inTransaction } from './database';
import { recheckDownloads } from './files/download';
import { defaultNameSql, isAdminGroupSql } from './groups';
import { publishToAccount, publishToAll } from './realtime/hub';
import { refreshRoomChannels } from './realtime/refresh';

type Admin = Parameters<typeof canPerformGlobalAction>[0] & { id: string };

// Group memberships decide which rooms an account reads, which file categories it sees and whether it maintains the
// programme or leads tournaments, including all of that through the admin group. Open connections and downloads follow first; then the
// clients reload their lists.
async function groupRightsChanged(accountIds: string[]) {
  if (accountIds.length === 0) return;
  await refreshRoomChannels(accountIds);
  await recheckDownloads();
  for (const accountId of accountIds) publishToAccount(accountId, 'chat:rooms', {});
  for (const accountId of accountIds) publishToAccount(accountId, 'files:changed', {});
  for (const accountId of accountIds) publishToAccount(accountId, 'schedule:changed', {});
  for (const accountId of accountIds) publishToAccount(accountId, 'tournaments:changed', {});
}

type GroupMember = { id: string; nickname: string; firstName: string; lastName: string; isBuiltInAdmin: boolean };
export type ManagedGroup = {
  id: string;
  name: string;
  // Set while the group shows the name of its language instead of the stored one.
  defaultName: DefaultGroupName | null;
  color: GroupColor;
  grantedActions: string[];
  members: GroupMember[];
  role: GroupRole;
  // Titles of the pages only this group is allowed to read; deleting the group lifts their restriction.
  soleReaderOf: string[];
  // Titles of the announcements addressed to this group alone; deleting the group withdraws them.
  soleAudienceOf: string[];
};

const selectGroupRole = `
  CASE WHEN EXISTS (SELECT 1 FROM installation i WHERE i.participant_group_id = g.id) THEN 'participants'
       WHEN ${isAdminGroupSql('g.id')} THEN 'admin'
       ELSE 'custom' END`;

// No other group is among the recipients of this announcement. The arguments are SQL expressions.
const soleAudienceSql = (announcementId: string, groupId: string) => `NOT EXISTS (
  SELECT 1 FROM announcement_audience other
  WHERE other.announcement_id = ${announcementId} AND other.group_id <> ${groupId})`;

// The groups under the names they show in this language, in the order of those names.
export async function listManagedGroups(language: Language): Promise<ManagedGroup[]> {
  const { rows } = await getDatabasePool().query<ManagedGroup>(
    `SELECT g.id::text AS id, g.name, g.color, ${defaultNameSql('g.id', 'g.default_name')} AS "defaultName",
            ARRAY(SELECT action_key FROM group_grants WHERE group_id = g.id ORDER BY action_key) AS "grantedActions",
            COALESCE((
              SELECT json_agg(json_build_object(
                       'id', a.id::text, 'nickname', a.nickname, 'firstName', a.first_name, 'lastName', a.last_name,
                       'isBuiltInAdmin', EXISTS (SELECT 1 FROM installation i WHERE i.initial_admin_id = a.id))
                     ORDER BY lower(a.nickname), a.id)
              FROM group_memberships m JOIN accounts a ON a.id = m.account_id
              WHERE m.group_id = g.id
            ), '[]'::json) AS members,
            ${selectGroupRole} AS role,
            ARRAY(
              SELECT p.title FROM page_readers r JOIN pages p ON p.id = r.page_id
              WHERE r.group_id = g.id
                AND NOT EXISTS (SELECT 1 FROM page_readers other WHERE other.page_id = r.page_id AND other.group_id <> g.id)
              ORDER BY lower(p.title), p.id
            ) AS "soleReaderOf",
            ARRAY(
              SELECT n.title FROM announcement_audience x JOIN announcements n ON n.id = x.announcement_id
              WHERE x.group_id = g.id AND ${soleAudienceSql('x.announcement_id', 'g.id')}
              ORDER BY lower(n.title), n.id
            ) AS "soleAudienceOf"
     FROM groups g`,
  );
  return labelGroups(language, rows);
}

// Without a colour the group starts neutral.
export async function createGroup(
  account: Admin, nameInput: unknown, colorInput: unknown = defaultGroupColor,
): Promise<'forbidden' | 'invalid' | 'reserved' | 'invalid-color' | 'duplicate' | { id: string }> {
  if (!canPerformGlobalAction(account, adminDashboardAction)) return 'forbidden';
  const name = normalizeGroupName(nameInput);
  if (name === null) return 'invalid';
  if (isReservedGroupName(name)) return 'reserved';
  if (!isGroupColor(colorInput)) return 'invalid-color';
  try {
    return await inTransaction(async (client) => {
      const { rows: [created] } = await client.query<{ id: string }>(
        'INSERT INTO groups (name, color) VALUES ($1, $2) RETURNING id::text AS id', [name, colorInput],
      );
      await recordAdminEvent(client, account, { action: 'group.created', target: { id: created!.id, name } });
      return { id: created!.id };
    });
  } catch (error) {
    if ((error as { code?: string }).code === '23505') return 'duplicate';
    throw error;
  }
}

// Locks the group row so concurrent changes to one group are applied one after the other.
async function lockGroup(client: PoolClient, groupId: string) {
  const { rows: [group] } = await client.query<{ id: string; name: string; color: GroupColor; isDefaultName: boolean; role: GroupRole }>(
    `SELECT g.id::text AS id, g.name, g.color, g.default_name AS "isDefaultName", ${selectGroupRole} AS role FROM groups g WHERE g.id = $1 FOR UPDATE`,
    [groupId],
  );
  return group ?? null;
}

async function accountName(client: PoolClient, accountId: string) {
  const { rows: [account] } = await client.query<{ nickname: string }>('SELECT nickname FROM accounts WHERE id = $1', [accountId]);
  return account!.nickname;
}

export async function addGroupMember(
  account: Admin, groupId: string, accountId: string,
): Promise<'forbidden' | 'not-found' | 'saved'> {
  if (!canPerformGlobalAction(account, adminDashboardAction)) return 'forbidden';
  const result = await inTransaction(async (client) => {
    const group = await lockGroup(client, groupId);
    if (!group) return 'not-found' as const;
    // Disabled accounts get no new groups.
    const { rowCount } = await client.query(
      `INSERT INTO group_memberships (account_id, group_id)
       SELECT id, $2 FROM accounts WHERE id = $1 AND status = 'active'
       ON CONFLICT DO NOTHING`,
      [accountId, groupId],
    );
    if (rowCount === 1) {
      await recordAdminEvent(client, account, {
        action: 'group.member-added', target: group, details: { account: { id: accountId, name: await accountName(client, accountId) } },
      });
      return 'added' as const;
    }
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
    if (rowCount !== 1) return 'saved' as const;
    await recordAdminEvent(client, account, {
      action: 'group.member-removed', target: group, details: { account: { id: accountId, name: await accountName(client, accountId) } },
    });
    return 'removed' as const;
  });
  if (result === 'removed') await groupRightsChanged([accountId]);
  return result === 'removed' ? 'saved' : result;
}

export async function setGroupGrant(
  account: Admin, groupId: string, action: unknown, granted: boolean,
): Promise<'forbidden' | 'invalid' | 'feature-off' | 'not-found' | 'admin-group' | 'saved'> {
  if (!canPerformGlobalAction(account, adminDashboardAction)) return 'forbidden';
  if (!isGrantableAction(action)) return 'invalid';
  if (!await isFeatureEnabled(featureOfAction(action))) return 'feature-off';
  const result = await inTransaction(async (client) => {
    const group = await lockGroup(client, groupId);
    if (!group) return 'not-found' as const;
    // The admin group holds every right implicitly; single grants would suggest otherwise.
    if (!hasSwitchableGrants(group.role)) return 'admin-group' as const;
    const { rowCount } = await client.query(
      granted
        ? 'INSERT INTO group_grants (group_id, action_key) VALUES ($1, $2) ON CONFLICT DO NOTHING'
        : 'DELETE FROM group_grants WHERE group_id = $1 AND action_key = $2',
      [groupId, action],
    );
    if (rowCount) {
      await recordAdminEvent(client, account, {
        action: granted ? 'group.right-granted' : 'group.right-revoked', target: group, details: { right: action },
      });
    }
    return 'saved' as const;
  });
  // An open programme or tournament shows or hides its buttons with the answer it loads next.
  if (result === 'saved' && action === manageScheduleAction) publishToAll('schedule:changed', {});
  if (result === 'saved' && action === manageTournamentsAction) publishToAll('tournaments:changed', {});
  return result;
}

// Every group may be recoloured, the default groups too: a colour grants nothing.
export async function setGroupColor(
  account: Admin, groupId: string, color: unknown,
): Promise<'forbidden' | 'invalid-color' | 'not-found' | 'saved'> {
  if (!canPerformGlobalAction(account, adminDashboardAction)) return 'forbidden';
  if (!isGroupColor(color)) return 'invalid-color';
  return inTransaction(async (client) => {
    const group = await lockGroup(client, groupId);
    if (!group) return 'not-found';
    if (group.color === color) return 'saved';
    await client.query('UPDATE groups SET color = $2 WHERE id = $1', [groupId, color]);
    await recordAdminEvent(client, account, {
      action: 'group.color-changed', target: group, details: { from: group.color, to: color },
    });
    return 'saved';
  });
}

export async function renameGroup(
  account: Admin, groupId: string, nameInput: unknown,
): Promise<'forbidden' | 'invalid' | 'reserved' | 'not-found' | 'admin-group' | 'duplicate' | 'saved'> {
  if (!canPerformGlobalAction(account, adminDashboardAction)) return 'forbidden';
  const name = normalizeGroupName(nameInput);
  if (name === null) return 'invalid';
  if (isReservedGroupName(name)) return 'reserved';
  try {
    return await inTransaction(async (client) => {
      const group = await lockGroup(client, groupId);
      if (!group) return 'not-found';
      if (!canRenameGroup(group.role)) return 'admin-group';
      if (group.name === name && !group.isDefaultName) return 'saved';
      // A renamed default group keeps the name its admin gave it, in every language.
      await client.query('UPDATE groups SET name = $2, default_name = false WHERE id = $1', [groupId, name]);
      await recordAdminEvent(client, account, { action: 'group.renamed', target: { id: groupId, name }, details: { from: group.name, to: name } });
      return 'saved';
    });
  } catch (error) {
    // The unique index on lower(name) decides concurrent and case-insensitive clashes.
    if ((error as { code?: string }).code === '23505') return 'duplicate';
    throw error;
  }
}

// Without this group, an announcement addressed to it alone would have no recipients left and so be open to everyone.
// Those are withdrawn and handed to the admin group. Returns how many there were.
async function closeAnnouncementsOf(client: PoolClient, groupId: string): Promise<number> {
  // Locking them first makes a concurrent deletion of another recipient group wait, so one of the two sees that it
  // removes the last one.
  await client.query(
    `SELECT 1 FROM announcements
     WHERE id IN (SELECT announcement_id FROM announcement_audience WHERE group_id = $1) ORDER BY id FOR UPDATE`, [groupId],
  );
  const { rows } = await client.query<{ id: string }>(
    `UPDATE announcements n SET withdrawn_at = COALESCE(n.withdrawn_at, CURRENT_TIMESTAMP)
     FROM announcement_audience x
     WHERE x.announcement_id = n.id AND x.group_id = $1 AND ${soleAudienceSql('n.id', '$1')}
     RETURNING n.id::text AS id`, [groupId],
  );
  if (rows.length === 0) return 0;
  await client.query(
    `INSERT INTO announcement_audience (announcement_id, group_id)
     SELECT announcement.id, g.id FROM unnest($1::bigint[]) AS announcement(id) CROSS JOIN groups g
     WHERE ${isAdminGroupSql('g.id')}`,
    [rows.map((row) => row.id)],
  );
  return rows.length;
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
    const withdrawnAnnouncements = await closeAnnouncementsOf(client, groupId);
    await client.query('DELETE FROM group_grants WHERE group_id = $1', [groupId]);
    const { rows: members } = await client.query<{ accountId: string }>(
      'DELETE FROM group_memberships WHERE group_id = $1 RETURNING account_id::text AS "accountId"', [groupId],
    );
    await client.query('DELETE FROM groups WHERE id = $1', [groupId]);
    await recordAdminEvent(client, account, { action: 'group.deleted', target: group, details: { members: members.length, withdrawnAnnouncements } });
    return { memberIds: members.map(({ accountId }) => accountId), withdrawnAnnouncements };
  });
  if (typeof result === 'string') return result;
  await groupRightsChanged(result.memberIds);
  if (result.withdrawnAnnouncements > 0) publishToAll('notifications:changed', {});
  return { removedMembers: result.memberIds.length };
}

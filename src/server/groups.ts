import 'server-only';
import type { GroupColor } from '@/domain/group-colors';
import type { DefaultGroupName } from '@/domain/group-name';
import type { Language } from '@/domain/i18n/languages';
import { labelGroups } from '@/domain/group-name';
import type { PoolClient } from 'pg';
import { getDatabasePool } from './database';

export type GroupWithGrants = {
  id: string;
  name: string;
  color: GroupColor;
  grantedActions: string[];
  isAdminGroup: boolean;
  defaultName: DefaultGroupName | null;
};

// The only SQL that identifies the admin group; `group_id` is the column naming the group.
export const isAdminGroupSql = (groupId: string) =>
  `EXISTS (SELECT 1 FROM installation i WHERE i.admin_group_id = ${groupId})`;

// Whether an account is in the admin group; `account_id` is the column naming the account.
export const isAdminAccountSql = (accountId: string) =>
  `EXISTS (SELECT 1 FROM group_memberships gm WHERE gm.account_id = ${accountId} AND ${isAdminGroupSql('gm.group_id')})`;

// Which default group shows its name in the language of the viewer: null for every group with a name of its own.
// `group_id` is the column naming the group, `flag` the column `default_name` of the same row.
export const defaultNameSql = (groupId: string, flag: string) => `CASE
  WHEN NOT ${flag} THEN NULL
  WHEN ${isAdminGroupSql(groupId)} THEN 'admin'
  ELSE 'participants' END`;

// `extraColumns`: more select items, each starting with a comma, for a query that joins more tables to `g`.
export const selectGroupsWithGrants = (extraColumns = '') => `
  SELECT g.id::text AS id, g.name, g.color, ${defaultNameSql('g.id', 'g.default_name')} AS "defaultName",
         ARRAY(
           SELECT action_key FROM group_grants
           WHERE group_id = g.id ORDER BY action_key
         ) AS "grantedActions",
         ${isAdminGroupSql('g.id')} AS "isAdminGroup"${extraColumns}
  FROM groups AS g`;

// What it takes to show a group as a chip.
export type GroupTagData = { id: string; name: string; color: GroupColor };

// A group tag as the database aggregates it: `defaultName` tells which default group shows its name in the viewer's language.
export type StoredGroupTag = GroupTagData & { defaultName: DefaultGroupName | null };

export const labelGroupTags = (language: Language, tags: readonly StoredGroupTag[]): GroupTagData[] =>
  labelGroups(language, tags).map(({ id, name, color }) => ({ id, name, color }));

// The groups to choose from, with the default groups under their name in this language.
export async function listGroupTags(language: Language): Promise<GroupTagData[]> {
  const { rows } = await getDatabasePool().query<GroupTagData & { defaultName: DefaultGroupName | null }>(
    `SELECT g.id::text AS id, g.name, g.color, ${defaultNameSql('g.id', 'g.default_name')} AS "defaultName" FROM groups g`,
  );
  return labelGroups(language, rows).map(({ id, name, color }) => ({ id, name, color }));
}

// Deleting a group locks it before the pages and announcements restricted to it. Whoever changes such a restriction
// takes the chosen groups first, in the same order, so the two wait for each other instead of deadlocking.
export async function lockChosenGroups(client: PoolClient, groupIds: readonly string[]) {
  await client.query('SELECT 1 FROM groups WHERE id = ANY($1::bigint[]) ORDER BY id FOR KEY SHARE', [groupIds]);
}

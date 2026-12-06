import 'server-only';
import type { GroupColor } from '@/domain/group-colors';

export type GroupWithGrants = {
  id: string;
  name: string;
  color: GroupColor;
  grantedActions: string[];
  isAdminGroup: boolean;
};

// The only SQL that identifies the admin group; `group_id` is the column naming the group.
export const isAdminGroupSql = (groupId: string) =>
  `EXISTS (SELECT 1 FROM installation i WHERE i.admin_group_id = ${groupId})`;

export const selectGroupsWithGrants = `
  SELECT g.id::text AS id, g.name, g.color,
         ARRAY(
           SELECT action_key FROM group_grants
           WHERE group_id = g.id ORDER BY action_key
         ) AS "grantedActions",
         ${isAdminGroupSql('g.id')} AS "isAdminGroup"
  FROM groups AS g`;

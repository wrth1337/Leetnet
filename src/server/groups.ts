import 'server-only';
import { getDatabasePool } from './database';

export type GroupWithGrants = {
  id: string;
  name: string;
  grantedActions: string[];
};

export const selectGroupsWithGrants = `
  SELECT g.id::text AS id, g.name,
         ARRAY(
           SELECT action_key FROM group_grants
           WHERE group_id = g.id ORDER BY action_key
         ) AS "grantedActions"
  FROM groups AS g`;

export async function listGroupsWithGrants(): Promise<GroupWithGrants[]> {
  const { rows } = await getDatabasePool().query<GroupWithGrants>(
    `${selectGroupsWithGrants} ORDER BY g.name, g.id`,
  );
  return rows;
}

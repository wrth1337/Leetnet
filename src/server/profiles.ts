// What every signed-in account may see of another one: only the fields the profile page shows.
import 'server-only';
import { isEntityId } from '@/domain/entity-id';
import type { GroupColor } from '@/domain/group-colors';
import { initialsOf } from '@/domain/initials';
import { getDatabasePool } from './database';

export type Profile = {
  id: string;
  nickname: string;
  fullName: string;
  initials: string;
  seat: string | null;
  active: boolean;
  groups: { name: string; color: GroupColor }[];
};

export async function readProfile(accountId: string): Promise<Profile | null> {
  if (!isEntityId(accountId)) return null;
  const { rows: [account] } = await getDatabasePool().query<{
    id: string; nickname: string; firstName: string; lastName: string; seat: string | null; active: boolean;
    groups: Profile['groups'];
  }>(
    `SELECT a.id::text AS id, a.nickname, a.first_name AS "firstName", a.last_name AS "lastName", a.seat,
            a.status = 'active' AS active,
            coalesce((SELECT json_agg(json_build_object('name', g.name, 'color', g.color) ORDER BY lower(g.name), g.id)
                      FROM group_memberships m JOIN groups g ON g.id = m.group_id WHERE m.account_id = a.id), '[]') AS groups
     FROM accounts a WHERE a.id = $1`, [accountId],
  );
  if (!account) return null;
  const { firstName, lastName, ...shown } = account;
  return { ...shown, fullName: `${firstName} ${lastName}`, initials: initialsOf(firstName, lastName, account.nickname) };
}

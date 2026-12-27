import 'server-only';
import type { Pool, PoolClient } from 'pg';
import type { Language } from '@/domain/i18n/languages';
import { defaultGroupLabelNames, groupLabel, type DefaultGroupName } from '@/domain/group-name';
import { adminDashboardAction, canPerformGlobalAction } from '@/domain/permissions';
import {
  isImportable, planImport, readImportFile, type ImportedAccount, type ImportGroup, type ImportPlanRow, type ImportRow,
} from '@/domain/participant-import';
import { recordAdminEvent } from './admin-events';
import { generateDefaultPassword } from './accounts/default-password';
import { hashPassword } from './accounts/password';
import { getDatabasePool, inTransaction } from './database';
import { defaultNameSql, isAdminGroupSql } from './groups';
import { insertParticipant } from './participants';
import { readPartyName } from './party-name';
import { lockNicknames } from './accounts/nicknames';

type Admin = Parameters<typeof canPerformGlobalAction>[0] & { id: string };
type Rejected = 'forbidden' | { kind: 'file-error'; message: string };

const maximumAttempts = 10;
// Hashing is deliberately slow and shares a few threads with logins and file transfers, so an import of
// hundreds of accounts leaves some of them free.
const parallelHashes = 2;

// `lockGroups` keeps the groups from being renamed or deleted until the transaction ends.
async function planAgainstDatabase(language: Language, database: Pool | PoolClient, rows: ImportRow[], lockGroups = false) {
  const { rows: stored } = await database.query<{ id: string; name: string; color: ImportGroup['color']; defaultName: DefaultGroupName | null }>(
    `SELECT g.id::text, g.name, g.color, ${defaultNameSql('g.id', 'g.default_name')} AS "defaultName"
     FROM groups g ORDER BY g.id${lockGroups ? ' FOR SHARE OF g' : ''}`,
  );
  // A default group is found by the name it shows and by the name of every other language.
  const groups: ImportGroup[] = stored.map((group) => ({
    id: group.id, color: group.color, name: groupLabel(language, group),
    otherNames: group.defaultName === null ? [] : [group.name, ...defaultGroupLabelNames(group.defaultName)],
  }));
  const { rows: accounts } = await database.query<{ nickname: string }>('SELECT nickname FROM accounts');
  return planImport(language, rows, accounts.map((account) => account.nickname), groups);
}

export async function previewImport(language: Language, actor: Admin, csv: unknown): Promise<Rejected | { kind: 'preview'; plan: ImportPlanRow[] }> {
  if (!canPerformGlobalAction(actor, adminDashboardAction)) return 'forbidden';
  const file = readImportFile(language, csv);
  if (file.kind === 'file-error') return file;
  return { kind: 'preview', plan: await planAgainstDatabase(language, getDatabasePool(), file.rows) };
}

async function createCredentials(count: number, signal: AbortSignal) {
  const credentials: { password: string; passwordHash: string }[] = [];
  while (credentials.length < count) {
    signal.throwIfAborted();
    credentials.push(...await Promise.all(Array.from(
      { length: Math.min(parallelHashes, count - credentials.length) },
      async () => {
        const password = generateDefaultPassword();
        return { password, passwordHash: await hashPassword(password) };
      },
    )));
  }
  return credentials;
}

// All accounts of the file or none. The returned passwords are stored nowhere, so an import whose request was
// aborted (`signal`) creates nothing: nobody would ever see them.
export async function importParticipants(language: Language, actor: Admin, csv: unknown, signal: AbortSignal): Promise<
  Rejected | { kind: 'invalid'; plan: ImportPlanRow[] } | { kind: 'created'; partyName: string | null; accounts: ImportedAccount[] }
> {
  if (!canPerformGlobalAction(actor, adminDashboardAction)) return 'forbidden';
  const file = readImportFile(language, csv);
  if (file.kind === 'file-error') return file;
  // Rejects faulty rows before the slow hashing; the transaction below checks again.
  const early = await planAgainstDatabase(language, getDatabasePool(), file.rows);
  if (!isImportable(early)) return { kind: 'invalid', plan: early };

  const credentials = await createCredentials(file.rows.length, signal);
  const partyName = await readPartyName();

  // Someone else may take one of the nicknames meanwhile; the UNIQUE constraint then rolls everything back and
  // the next attempt picks free ones.
  for (let attempt = 0; attempt < maximumAttempts; attempt += 1) {
    try {
      return await inTransaction(async (client) => {
        await lockNicknames(client);
        const plan = await planAgainstDatabase(language, client, file.rows, true);
        if (!isImportable(plan)) return { kind: 'invalid' as const, plan };
        const accounts: ImportedAccount[] = [];
        for (const [index, row] of plan.entries()) {
          const { firstName, lastName, seat, groupIds } = row;
          const nickname = row.nickname!;
          const { password, passwordHash } = credentials[index]!;
          const id = await insertParticipant(client, { nickname, firstName, lastName, seat, passwordHash });
          await client.query(
            `INSERT INTO group_memberships (account_id, group_id)
             SELECT $1, unnest($2::bigint[]) ON CONFLICT DO NOTHING`,
            [id, groupIds],
          );
          accounts.push({ firstName, lastName, seat, nickname, password });
        }
        const { rows: adminGroups } = await client.query<{ id: string }>(
          `SELECT g.id::text AS id FROM groups g WHERE ${isAdminGroupSql('g.id')}`,
        );
        const admins = plan.filter(({ groupIds }) => adminGroups.some(({ id }) => groupIds.includes(id))).length;
        await recordAdminEvent(client, actor, { action: 'account.imported', details: { count: accounts.length, admins } });
        // The last moment at which the accounts can still be taken back.
        signal.throwIfAborted();
        return { kind: 'created' as const, partyName, accounts };
      });
    } catch (error) {
      if ((error as { code?: string }).code !== '23505') throw error;
    }
  }
  throw new Error('Could not find free nicknames for the import.');
}

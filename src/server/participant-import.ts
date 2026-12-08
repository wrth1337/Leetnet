import 'server-only';
import type { Pool, PoolClient } from 'pg';
import { adminDashboardAction, canPerformGlobalAction } from '@/domain/permissions';
import {
  isImportable, planImport, readImportFile, type ImportedAccount, type ImportGroup, type ImportPlanRow, type ImportRow,
} from '@/domain/participant-import';
import { generateDefaultPassword } from './accounts/default-password';
import { hashPassword } from './accounts/password';
import { getDatabasePool, inTransaction } from './database';
import { insertParticipant } from './participants';
import { readPartyName } from './party-name';

type Admin = Parameters<typeof canPerformGlobalAction>[0];
type Rejected = 'forbidden' | { kind: 'file-error'; message: string };

const maximumAttempts = 10;
// Hashing is deliberately slow and shares a few threads with logins and file transfers, so an import of
// hundreds of accounts leaves some of them free.
const parallelHashes = 2;

// `lockGroups` keeps the groups from being renamed or deleted until the transaction ends.
async function planAgainstDatabase(database: Pool | PoolClient, rows: ImportRow[], lockGroups = false) {
  const { rows: groups } = await database.query<ImportGroup>(
    `SELECT id::text, name, color FROM groups ORDER BY id${lockGroups ? ' FOR SHARE' : ''}`,
  );
  const { rows: accounts } = await database.query<{ nickname: string }>('SELECT nickname FROM accounts');
  return planImport(rows, accounts.map((account) => account.nickname), groups);
}

export async function previewImport(actor: Admin, csv: unknown): Promise<Rejected | { kind: 'preview'; plan: ImportPlanRow[] }> {
  if (!canPerformGlobalAction(actor, adminDashboardAction)) return 'forbidden';
  const file = readImportFile(csv);
  if (file.kind === 'file-error') return file;
  return { kind: 'preview', plan: await planAgainstDatabase(getDatabasePool(), file.rows) };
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
export async function importParticipants(actor: Admin, csv: unknown, signal: AbortSignal): Promise<
  Rejected | { kind: 'invalid'; plan: ImportPlanRow[] } | { kind: 'created'; partyName: string | null; accounts: ImportedAccount[] }
> {
  if (!canPerformGlobalAction(actor, adminDashboardAction)) return 'forbidden';
  const file = readImportFile(csv);
  if (file.kind === 'file-error') return file;
  // Rejects faulty rows before the slow hashing; the transaction below checks again.
  const early = await planAgainstDatabase(getDatabasePool(), file.rows);
  if (!isImportable(early)) return { kind: 'invalid', plan: early };

  const credentials = await createCredentials(file.rows.length, signal);
  const partyName = await readPartyName();

  // Someone else may take one of the nicknames meanwhile; the UNIQUE constraint then rolls everything back and
  // the next attempt picks free ones.
  for (let attempt = 0; attempt < maximumAttempts; attempt += 1) {
    try {
      return await inTransaction(async (client) => {
        const plan = await planAgainstDatabase(client, file.rows, true);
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

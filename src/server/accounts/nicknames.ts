import 'server-only';
import type { PoolClient } from 'pg';

// Every transaction that gives an account a nickname takes this lock before it reads the nicknames in use.
// The UNIQUE constraint only refuses equal spellings, not names that merely look alike.
export async function lockNicknames(client: PoolClient): Promise<void> {
  await client.query("SELECT pg_advisory_xact_lock(hashtext('leetnet.nicknames'))");
}

import 'server-only';
import pg from 'pg';
import { operatingSetting } from './environment.ts';

// The custom server and Next.js load their own copy of this module; the pool lives on globalThis so that both use one
// (the same way as realtime/hub.ts).
const poolKey = Symbol.for('leetnet.databasePool');
const shared = globalThis as { [poolKey]?: pg.Pool };

// Connections one process opens at most. Requests wait for a free one; a LAN party's load is far below this.
const databasePoolSize = 10;

export function createDatabasePool() {
  const password = operatingSetting('DB_PASSWORD');
  if (!password) throw new Error('LEETNET_DB_PASSWORD must be set.');

  return new pg.Pool({
    host: operatingSetting('DB_HOST') || '127.0.0.1',
    port: Number(operatingSetting('DB_PORT') || '5432'),
    database: operatingSetting('DB_NAME') || 'lantern',
    user: operatingSetting('DB_USER') || 'lantern',
    password,
    max: databasePoolSize,
    connectionTimeoutMillis: 5_000,
  });
}

export function getDatabasePool(): pg.Pool {
  if (!shared[poolKey]) {
    const pool = createDatabasePool();
    pool.on('error', (error) => console.error('PostgreSQL connection lost:', error.message));
    shared[poolKey] = pool;
  }
  return shared[poolKey];
}

// A timestamptz column as ISO 8601 in UTC with microseconds, so the strings sort like the database sorts.
export const utcTimestamp = (column: string) => `to_char(${column} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;

// Runs `work` in one transaction; an error rolls everything back.
export async function inTransaction<T>(work: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await getDatabasePool().connect();
  // A connection whose ROLLBACK failed may still be inside a transaction, so the pool drops it.
  let discardConnection = false;
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      discardConnection = true;
    }
    throw error;
  } finally {
    client.release(discardConnection);
  }
}

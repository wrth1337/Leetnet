import 'server-only';
import pg from 'pg';

let pool: pg.Pool | undefined;

export function createDatabasePool() {
  const password = process.env.LANTERN_DB_PASSWORD;
  if (!password) throw new Error('LANTERN_DB_PASSWORD must be set.');

  return new pg.Pool({
    host: process.env.LANTERN_DB_HOST || '127.0.0.1',
    port: Number(process.env.LANTERN_DB_PORT || '5432'),
    database: process.env.LANTERN_DB_NAME || 'lantern',
    user: process.env.LANTERN_DB_USER || 'lantern',
    password,
    connectionTimeoutMillis: 5_000,
  });
}

export function getDatabasePool(): pg.Pool {
  if (!pool) {
    pool = createDatabasePool();
    pool.on('error', (error) => console.error('PostgreSQL connection lost:', error.message));
  }
  return pool;
}

// A timestamptz column as ISO 8601 in UTC with microseconds, so the strings sort like the database sorts.
export const utcTimestamp = (column: string) => `to_char(${column} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;

// Runs `work` in one transaction; an error rolls everything back.
export async function inTransaction<T>(work: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await getDatabasePool().connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

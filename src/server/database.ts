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

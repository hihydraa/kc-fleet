import { Pool, type QueryResultRow } from 'pg';

declare global {
  // eslint-disable-next-line no-var
  var _kcPool: Pool | undefined;
}

function makePool() {
  const connectionString = process.env.POSTGRES_URL;
  if (!connectionString) throw new Error('POSTGRES_URL is not set');
  return new Pool({
    connectionString,
    max: 3,
    idleTimeoutMillis: 10_000,
    // Neon/Vercel connection strings carry sslmode=require; a local socket or
    // plain localhost URL carries none and must not be forced into TLS.
    ssl: /sslmode=(require|verify)/.test(connectionString) ? { rejectUnauthorized: false } : undefined,
  });
}

export const pool: Pool = global._kcPool ?? makePool();
if (process.env.NODE_ENV !== 'production') global._kcPool = pool;

/** Run a query and get the rows back, typed. */
export async function q<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: unknown[] = []
): Promise<T[]> {
  const res = await pool.query<T>(text, params);
  return res.rows;
}

/** Run a query expecting at most one row. */
export async function q1<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: unknown[] = []
): Promise<T | null> {
  const rows = await q<T>(text, params);
  return rows[0] ?? null;
}

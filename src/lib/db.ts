import { Pool, type QueryResultRow } from 'pg';

declare global {
  // eslint-disable-next-line no-var
  var _kcPool: Pool | undefined;
}

/**
 * Different hosts inject the connection string under different names.
 * Vercel's own Postgres used POSTGRES_URL; the Neon integration sets
 * DATABASE_URL. Accept whichever is present rather than making the operator
 * duplicate the value by hand.
 */
const URL_VARS = ['POSTGRES_URL', 'DATABASE_URL', 'POSTGRES_PRISMA_URL'] as const;

function connectionString(): string {
  for (const name of URL_VARS) {
    const v = process.env[name];
    if (v && v.trim()) return v.trim();
  }
  throw new Error(
    'ไม่พบ connection string ของฐานข้อมูล — ตั้งค่า POSTGRES_URL หรือ DATABASE_URL ' +
      '(ถ้าใช้ Neon ผ่าน Vercel Marketplace ตัวแปรจะถูกตั้งให้อัตโนมัติหลังเชื่อมโปรเจกต์)'
  );
}

/**
 * Built on first query, not on import: a deploy whose database is not connected
 * yet still builds and starts, and fails only on the page that actually needs
 * data, with a message that says what is missing.
 */
function getPool(): Pool {
  if (global._kcPool) return global._kcPool;
  const cs = connectionString();
  const pool = new Pool({
    connectionString: cs,
    max: 3,
    idleTimeoutMillis: 10_000,
    // Managed hosts put sslmode=require in the string; a local socket or plain
    // localhost URL carries none and must not be forced into TLS.
    ssl: /sslmode=(require|verify)/.test(cs) ? { rejectUnauthorized: false } : undefined,
  });
  global._kcPool = pool;
  return pool;
}

/** Run a query and get the rows back, typed. */
export async function q<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: unknown[] = []
): Promise<T[]> {
  const res = await getPool().query<T>(text, params);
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

/**
 * Run a whole SQL script (many statements, transaction control included).
 * node-postgres uses the simple query protocol when no parameter array is
 * passed, which is the only way a multi-statement script runs in one go.
 * Never call this with text built from user input.
 */
export async function exec(sql: string): Promise<void> {
  await getPool().query(sql);
}

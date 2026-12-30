import 'server-only';
import { q } from './db';

/**
 * Every migration the code expects, oldest first. Must match the list the
 * setup route runs; the seeds are deliberately left out because a database
 * without demo data is not behind, it is just clean.
 */
export const REQUIRED = [
  '001_schema.sql', '003_auth.sql', '004_invoices.sql', '005_payments.sql',
  '007_allocations.sql', '008_fix_available.sql', '009_forecourt.sql',
  '011_portal.sql', '013_payment_intents.sql', '014_worker.sql',
  '015_express.sql', '016_migrations.sql', '017_pump_view_limit.sql', '018_vansale_receipts.sql', '010_seed_pumps.sql',
];

export type SchemaStatus = { ok: boolean; pending: string[]; unknown: boolean };

/**
 * Whether the database has had everything this build needs.
 *
 * Deliberately cheap and failure-tolerant: one small query, and any problem
 * reading it is reported as "cannot tell" rather than throwing. A health check
 * that can take the site down is worse than no health check.
 */
export async function schemaStatus(): Promise<SchemaStatus> {
  try {
    const rows = await q<{ file: string }>(`select file from schema_migrations`);
    const have = new Set(rows.map((r) => r.file));
    const pending = REQUIRED.filter((f) => !have.has(f));
    return { ok: pending.length === 0, pending, unknown: false };
  } catch {
    // No schema_migrations table at all: either a brand-new database or one
    // that has not been updated since this feature arrived. Both need /setup.
    return { ok: false, pending: [], unknown: true };
  }
}

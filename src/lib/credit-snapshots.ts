import 'server-only';
import { q } from './db';
import { audit } from './audit';
import type { CreditRow } from './vansale-parse';

export type SaveSnapshotResult = {
  seen: number;
  saved: number;
  unknownCodes: string[];
};

/**
 * Upsert a batch of Vansale credit-balance rows as new snapshots (the table is
 * append-only; see vansale_credit_snapshots). Rows for a customer code we do
 * not know are reported back, not dropped — same reasoning as saveInvoices.
 */
export async function saveCreditSnapshots(rows: CreditRow[], actor: string): Promise<SaveSnapshotResult> {
  if (rows.length === 0) return { seen: 0, saved: 0, unknownCodes: [] };

  const codes = rows.map((r) => r.customer_code);
  const inserted = await q<{ code: string }>(
    `with incoming as (
       select * from unnest(
         $1::text[], $2::numeric[], $3::numeric[], $4::numeric[], $5::int[]
       ) as t(code, lim, remaining, overdue, days)
     )
     insert into vansale_credit_snapshots
       (company_id, credit_limit, credit_remaining, overdue_amount, overdue_days, source)
     select c.id,
            case when i.lim > 0 then i.lim else c.credit_limit end,
            i.remaining, i.overdue, i.days, 'csv'
     from incoming i
     join fleet_companies c on c.vansale_customer_code = i.code
     returning (select vansale_customer_code from fleet_companies f where f.id = company_id) as code`,
    [
      codes,
      rows.map((r) => r.credit_limit),
      rows.map((r) => r.credit_remaining),
      rows.map((r) => r.overdue_amount),
      rows.map((r) => r.overdue_days),
    ]
  );

  const known = new Set(inserted.map((r) => r.code));
  const unknownCodes = Array.from(new Set(codes.filter((c) => !known.has(c))));

  await audit({
    actor,
    action: 'import',
    entity: 'credit_snapshot',
    after: { rows: codes.length, imported: inserted.length, unknownCodes },
  });

  return { seen: rows.length, saved: inserted.length, unknownCodes };
}

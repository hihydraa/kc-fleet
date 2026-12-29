import { q } from './db';
import { audit } from './audit';

/**
 * Removing bills that were imported to try something out.
 *
 * This exists because testing the Vansale pull meant pointing it at a real
 * branch - สีดา does not exist in Vansale yet - and real bills for a van route
 * that has nothing to do with Fleet landed in the live database. There was no
 * way to take them out again, which made every test a decision to live with
 * the mess.
 *
 * The rule that matters: a bill that has been allocated against is never
 * deleted here, whatever is asked. Once money has been matched to a bill, the
 * bill is part of the record of that payment, and removing it would leave an
 * allocation pointing at nothing. Those are reported as kept rather than
 * silently skipped.
 */

export type ImportedBranch = {
  branch: string;
  bills: number;
  outstanding: string;
  allocated: number;        // bills that payments have been matched to
  unknown_codes: number;    // bills whose customer is not a Fleet company
  newest: string | null;
};

/** Every branch that has bills, with what deleting it would and would not touch. */
export async function importedBranches(): Promise<ImportedBranch[]> {
  return q<ImportedBranch>(
    `with b as (
       select
         coalesce(nullif(split_part(i.branch, ' :', 1), ''), '(ไม่ระบุสาขา)') as branch,
         i.document_no,
         i.outstanding,
         i.captured_at,
         exists (select 1 from allocation_lines l where l.document_no = i.document_no) as allocated,
         not exists (
           select 1 from fleet_companies c where c.vansale_customer_code = i.customer_code
         ) as unknown_code
       from vansale_invoices i
     )
     select branch,
            count(*)::int                                   as bills,
            to_char(sum(outstanding), 'FM999,999,999,990.00')      as outstanding,
            count(*) filter (where allocated)::int           as allocated,
            count(*) filter (where unknown_code)::int        as unknown_codes,
            to_char(max(captured_at) at time zone 'Asia/Bangkok', 'DD/MM/YYYY HH24:MI') as newest
     from b
     group by branch
     order by bills desc, branch`
  );
}

export type RemoveResult = { deleted: number; kept: number };

/**
 * Deletes a branch's imported bills. Bills with an allocation against them
 * stay, and are counted in `kept` so the caller can say so out loud.
 */
export async function removeImportedBranch(
  branch: string,
  actor: string
): Promise<RemoveResult> {
  const [before] = await q<{ n: string }>(
    `select count(*)::text as n from vansale_invoices
     where coalesce(nullif(split_part(branch, ' :', 1), ''), '(ไม่ระบุสาขา)') = $1`,
    [branch]
  );
  const total = Number(before?.n ?? 0);
  if (total === 0) return { deleted: 0, kept: 0 };

  const gone = await q<{ document_no: string }>(
    `delete from vansale_invoices i
      where coalesce(nullif(split_part(i.branch, ' :', 1), ''), '(ไม่ระบุสาขา)') = $1
        and not exists (
          select 1 from allocation_lines l where l.document_no = i.document_no
        )
      returning i.document_no`,
    [branch]
  );

  const result = { deleted: gone.length, kept: total - gone.length };
  await audit({
    actor,
    action: 'invoices.remove_branch',
    entity: 'vansale_invoices',
    entityId: branch,
    before: { bills: total },
    after: result,
  });
  return result;
}

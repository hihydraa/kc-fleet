import 'server-only';
import { q, q1 } from './db';
import type { InvoiceRow } from './vansale-parse';

export type SaveResult = {
  seen: number;
  saved: number;
  unknownCodes: string[];
};

/**
 * Upsert a batch of invoices by document number.
 *
 * Invoices for customers we do not know are STORED, not dropped: an
 * unrecognised code almost always means the code on our company record is
 * wrong, and silently discarding those rows hides the mistake. They are
 * reported back so someone can fix the company record.
 */
export async function saveInvoices(
  rows: InvoiceRow[],
  source: string,
  actor: string
): Promise<SaveResult> {
  if (rows.length === 0) {
    await q(`insert into invoice_imports (source, rows_seen, rows_saved, actor) values ($1,0,0,$2)`,
      [source, actor]);
    return { seen: 0, saved: 0, unknownCodes: [] };
  }

  const cols = <T,>(pick: (r: InvoiceRow) => T) => rows.map(pick);
  const saved = await q<{ document_no: string }>(
    `insert into vansale_invoices (
       document_no, doc_date, customer_code, customer_name, branch,
       amount, paid, outstanding, payment_status,
       credit_term_days, overdue_days, doc_note, status_as_of, captured_at)
     select * from unnest(
       $1::text[], $2::date[], $3::text[], $4::text[], $5::text[],
       $6::numeric[], $7::numeric[], $8::numeric[], $9::text[],
       $10::int[], $11::int[], $12::text[]
     ) as t(document_no, doc_date, customer_code, customer_name, branch,
            amount, paid, outstanding, payment_status,
            credit_term_days, overdue_days, doc_note),
     lateral (select now() as status_as_of, now() as captured_at) ts
     on conflict (document_no) do update set
       -- coalesce on the descriptive fields: an export that leaves a column out
       -- must not erase what an earlier, fuller export already recorded.
       -- The money and ageing columns are overwritten, because those are the
       -- figures we are importing to refresh.
       doc_date         = coalesce(excluded.doc_date,       vansale_invoices.doc_date),
       customer_code    = excluded.customer_code,
       customer_name    = coalesce(excluded.customer_name,  vansale_invoices.customer_name),
       branch           = coalesce(excluded.branch,         vansale_invoices.branch),
       amount           = excluded.amount,
       paid             = excluded.paid,
       outstanding      = excluded.outstanding,
       payment_status   = coalesce(excluded.payment_status, vansale_invoices.payment_status),
       credit_term_days = greatest(excluded.credit_term_days, vansale_invoices.credit_term_days),
       overdue_days     = excluded.overdue_days,
       doc_note         = coalesce(excluded.doc_note,       vansale_invoices.doc_note),
       status_as_of     = excluded.status_as_of,
       captured_at      = excluded.captured_at
     returning document_no`,
    [
      cols((r) => r.document_no), cols((r) => r.doc_date), cols((r) => r.customer_code),
      cols((r) => r.customer_name), cols((r) => r.branch),
      cols((r) => r.amount), cols((r) => r.paid), cols((r) => r.outstanding),
      cols((r) => r.payment_status), cols((r) => r.credit_term_days),
      cols((r) => r.overdue_days), cols((r) => r.doc_note),
    ]
  );

  const codes = Array.from(new Set(rows.map((r) => r.customer_code)));
  const known = await q<{ vansale_customer_code: string }>(
    `select vansale_customer_code from fleet_companies where vansale_customer_code = any($1::text[])`,
    [codes]
  );
  const knownSet = new Set(known.map((k) => k.vansale_customer_code));
  const unknownCodes = codes.filter((c) => !knownSet.has(c));

  await q(
    `insert into invoice_imports (source, rows_seen, rows_saved, unknown_codes, actor)
     values ($1, $2, $3, $4::text[], $5)`,
    [source, rows.length, saved.length, unknownCodes, actor]
  );

  return { seen: rows.length, saved: saved.length, unknownCodes };
}

export async function lastImport() {
  return q1<{ at: string; source: string; rows_saved: number }>(
    `select at, source, rows_saved from invoice_imports order by at desc limit 1`
  );
}

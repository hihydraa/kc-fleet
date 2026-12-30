import { q, q1 } from './db';
import { audit } from './audit';

/**
 * Producing the CSV that Vansale's own import page takes.
 *
 * Using Vansale's import rather than driving its data-entry form is a
 * deliberate choice: it is the route the vendor built and validates, a person
 * can read the file before it goes in, and it will outlive a redesign of the
 * screen. The cost is that its rules are the vendor's, not ours, and rule 7 -
 * the amount must equal the outstanding exactly - rules out part payments.
 *
 * So each confirmed allocation splits in two: the bills paid in full, which
 * go in the file, and anything else, which waits for a person and says why.
 * Nothing here writes to Vansale. A person uploads the file.
 */

export type ReceiptLine = {
  id: string;
  document_no: string;
  amount: string;
  partial: boolean;
  company_name: string | null;
  vansale_customer_code: string | null;
  trans_ref: string | null;
  confirmed_at: string;
  doc_type: 'SI' | 'SJ';
  outstanding_now: string | null;
  blocked: string | null;
};

export async function receiptTodo(): Promise<ReceiptLine[]> {
  return q<ReceiptLine>(
    `select id::text, document_no, amount::text, partial, company_name,
            vansale_customer_code, trans_ref,
            to_char(confirmed_at at time zone 'Asia/Bangkok', 'DD/MM/YYYY HH24:MI') as confirmed_at,
            doc_type, outstanding_now::text, blocked
     from vansale_receipt_todo
     order by blocked nulls first, confirmed_at, document_no`
  );
}

export const ready = (rows: ReceiptLine[], type: 'SI' | 'SJ') =>
  rows.filter((r) => !r.blocked && r.doc_type === type);

/**
 * The file itself: the two columns the import page shows, and nothing else.
 *
 * Written as UTF-8 with a byte-order mark. The header is Thai, so the encoding
 * has to be right for Vansale to recognise the columns at all, and the mark is
 * also what makes Excel open the file with the Thai intact rather than as
 * mojibake - which matters because somebody is meant to read this before
 * uploading it.
 */
export function buildCsv(rows: ReceiptLine[]): string {
  const cell = (v: string) => (/[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v);
  const lines = [['เลขที่เอกสาร', 'จำนวนเงิน'].join(',')];
  for (const r of rows) {
    // Plain digits: no thousands separator, two decimal places, which is how
    // the amounts appear in Vansale's own example file.
    lines.push([cell(r.document_no), Number(r.amount).toFixed(2)].join(','));
  }
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}

export type KeyedResult = { marked: number; batch: string };

/**
 * Records that a file was uploaded and accepted.
 *
 * This marks our side only - Vansale has already been changed by the person
 * who uploaded. So it asks for the count they saw, and refuses when it does
 * not match what we are about to mark: a file where Vansale took eight of ten
 * rows must not leave this system believing all ten are done.
 */
export async function markKeyed(
  ids: string[],
  expected: number,
  actor: string
): Promise<KeyedResult> {
  if (ids.length === 0) throw new Error('ไม่มีรายการให้บันทึก');
  if (ids.length !== expected) {
    throw new Error(
      `จำนวนไม่ตรงกัน: ในระบบมี ${ids.length} รายการ แต่แจ้งว่านำเข้าสำเร็จ ${expected} รายการ ` +
      'กรุณาตรวจผลที่ Vansale อีกครั้ง'
    );
  }
  const row = await q1<{ n: string }>(`select nextval('vansale_batch_seq')::text as n`);
  const batch = 'VS' + new Date().toISOString().slice(2, 10).replace(/-/g, '') +
                '-' + String(row?.n ?? '0').padStart(3, '0');

  const done = await q<{ id: string }>(
    `update allocation_lines
        set vansale_keyed_at = now(), vansale_keyed_by = $2, vansale_batch = $3
      where id = any($1::bigint[]) and vansale_keyed_at is null
      returning id`,
    [ids, actor, batch]
  );

  await audit({
    actor, action: 'vansale.receipt_imported', entity: 'allocation_lines',
    entityId: batch, after: { marked: done.length, batch },
  });
  return { marked: done.length, batch };
}

/**
 * `seconds_ago` is here so the page can confirm a just-finished import at the
 * top of the page.
 *
 * The confirmation used to live inside the group it belonged to, which was
 * removed from the page the moment the import succeeded - so the one outcome
 * someone saw after uploading a file was the list silently emptying. That is
 * the same mistake as the customer payment screen, and it is worse here: a
 * person who cannot tell whether it worked uploads the file to Vansale again,
 * and the second upload creates a second set of receipts in the accounts.
 */
export async function keyedHistory(limit = 20) {
  return q<{ batch: string; lines: string; total: string; who: string; at: string; seconds_ago: string }>(
    `select vansale_batch as batch, count(*)::text as lines,
            to_char(sum(amount), 'FM999,999,999,990.00') as total,
            min(vansale_keyed_by) as who,
            to_char(max(vansale_keyed_at) at time zone 'Asia/Bangkok', 'DD/MM/YYYY HH24:MI') as at,
            floor(extract(epoch from now() - max(vansale_keyed_at)))::text as seconds_ago
       from allocation_lines
      where vansale_keyed_at is not null
      group by vansale_batch
      order by max(vansale_keyed_at) desc
      limit $1`,
    [limit]
  );
}

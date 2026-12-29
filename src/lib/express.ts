import 'server-only';
import { q, q1 } from './db';

export type ExpressRow = {
  draft_id: string; created_at: string; company_name: string; vansale_customer_code: string;
  paid_amount: string; allocated: string; remainder: string; draft_status: string;
  vansale_receipt_no: string | null; vansale_keyed_at: string | null;
  express_ref: string | null; express_keyed_by: string | null; express_keyed_at: string | null;
  express_note: string | null;
  trans_ref: string | null; slip_datetime: string | null; sender_name: string | null;
  sender_bank: string | null; receiver_masked: string | null; payment_source: string | null;
  submitted_by: string | null; receiving_account: string | null;
  line_count: number; line_total: string; totals_agree: boolean | null;
};

export const expressTodo = () =>
  q<ExpressRow>(`select * from express_worklist where express_keyed_at is null
                  order by created_at`);

export const expressDone = (limit = 25) =>
  q<ExpressRow>(`select * from express_worklist where express_keyed_at is not null
                  order by express_keyed_at desc limit $1`, [limit]);

export const draftLines = (draftId: string) =>
  q<{ document_no: string; amount: string; outstanding_before: string; partial: boolean }>(
    `select document_no, amount::text, outstanding_before::text, partial
       from allocation_lines where draft_id = $1 order by document_no`, [draftId]);

/**
 * Marks that accounting has keyed this into Express.
 *
 * Refuses a second time rather than overwriting: two people working the same
 * list must not be able to both claim it, and a changed reference number
 * afterwards would hide that it was keyed twice.
 */
export async function markExpressKeyed(
  draftId: string, ref: string, note: string, by: string
) {
  return q1<{ id: string }>(
    `update allocation_drafts
        set express_ref = $2, express_note = nullif($3,''),
            express_keyed_by = $4, express_keyed_at = now()
      where id = $1 and express_keyed_at is null
      returning id`,
    [draftId, ref, note, by]
  );
}

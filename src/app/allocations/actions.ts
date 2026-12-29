'use server';

import { revalidatePath } from 'next/cache';
import { q, q1 } from '@/lib/db';
import { audit } from '@/lib/audit';
import { requireEditor } from '@/lib/auth';
import { allocateFifo, type OpenInvoice } from '@/lib/allocate';
import { enqueueReceipt } from '@/lib/jobs';

const str = (fd: FormData, k: string) => String(fd.get(k) ?? '').trim();

export async function confirmDraft(fd: FormData) {
  const me = await requireEditor();
  const id = str(fd, 'id');
  const row = await q1<{ status: string }>(`select status from allocation_drafts where id = $1`, [id]);
  if (row?.status !== 'DRAFT') return;

  await q(
    `update allocation_drafts
     set status = 'CONFIRMED', confirmed_by = $2, confirmed_at = now()
     where id = $1 and status = 'DRAFT'`,
    [id, me.username]
  );
  // Confirmed is the moment this becomes work for the bot. In SHADOW the job
  // still runs and still reports what it would have keyed; it just does not
  // press save.
  await enqueueReceipt(id);
  await audit({ actor: me.username, action: 'confirm', entity: 'allocation_draft', entityId: id });
  revalidatePath('/allocations');
}

export async function rejectDraft(fd: FormData) {
  const me = await requireEditor();
  const id = str(fd, 'id');
  const reason = str(fd, 'reason');

  // Rejecting takes the provisional credit back: the money was not accepted,
  // so the limit it propped up has to come down with it.
  await q(
    `update allocation_drafts set status = 'REJECTED', note = nullif($2,''),
       confirmed_by = $3, confirmed_at = now()
     where id = $1 and status in ('DRAFT','CONFIRMED')`,
    [id, reason, me.username]
  );
  await q(
    `update provisional_credits
     set reversed_at = now(), reverse_reason = 'ยกเลิกรายการตัดบิล'
     where draft_id = $1 and reversed_at is null`,
    [id]
  );
  await audit({ actor: me.username, action: 'reject', entity: 'allocation_draft', entityId: id,
                after: { reason } });
  revalidatePath('/allocations');
  revalidatePath('/');
}

/**
 * Accounting has keyed the receipt into Vansale.
 *
 * This is the moment Vansale's own remaining credit includes the payment, so
 * the provisional credit must come off now — otherwise the same money would
 * count twice and the customer would appear to have more room than they do.
 */
export async function markKeyed(fd: FormData) {
  const me = await requireEditor();
  const id = str(fd, 'id');
  const receiptNo = str(fd, 'receipt_no');

  const updated = await q<{ id: string }>(
    `update allocation_drafts
     set status = 'KEYED', keyed_by = $2, keyed_at = now(),
         vansale_receipt_no = nullif($3,'')
     where id = $1 and status = 'CONFIRMED'
     returning id`,
    [id, me.username, receiptNo]
  );
  if (updated.length === 0) return;

  await q(
    `update provisional_credits
     set reversed_at = now(), reverse_reason = 'คีย์ใบรับชำระเข้า Vansale แล้ว'
     where draft_id = $1 and reversed_at is null`,
    [id]
  );
  await audit({ actor: me.username, action: 'keyed', entity: 'allocation_draft', entityId: id,
                after: { receiptNo } });
  revalidatePath('/allocations');
  revalidatePath('/');
}

/**
 * Re-propose, allowing the leftover to part-pay the next invoice.
 *
 * Clearing whole invoices only is the safer default, but it means a payment
 * smaller than the oldest open bill clears nothing at all. Rather than bend
 * the default, accounting can ask for the partial version and see it before
 * agreeing to it.
 */
export async function reproposePartial(fd: FormData) {
  const me = await requireEditor();
  const id = str(fd, 'id');

  const d = await q1<{ amount: string; status: string; customer_code: string }>(
    `select d.amount, d.status, c.vansale_customer_code as customer_code
     from allocation_drafts d
     join fleet_companies c on c.id = d.company_id
     where d.id = $1`,
    [id]
  );
  if (!d || d.status !== 'DRAFT') return;

  const open = await q<OpenInvoice>(
    `select document_no, outstanding::float8 as outstanding, doc_date::text as doc_date, overdue_days
     from vansale_invoices where customer_code = $1 and outstanding > 0`,
    [d.customer_code]
  );
  const plan = allocateFifo(Number(d.amount), open, { allowPartial: true });

  await q(`delete from allocation_lines where draft_id = $1`, [id]);
  if (plan.lines.length > 0) {
    await q(
      `insert into allocation_lines (draft_id, document_no, amount, outstanding_before, partial)
       select $1, * from unnest($2::text[], $3::numeric[], $4::numeric[], $5::bool[])`,
      [
        id,
        plan.lines.map((l) => l.document_no),
        plan.lines.map((l) => l.amount),
        plan.lines.map((l) => l.outstanding_before),
        plan.lines.map((l) => l.partial),
      ]
    );
  }
  await q(
    `update allocation_drafts set allocated = $2, remainder = $3,
       note = 'เสนอใหม่แบบตัดเศษกับบิลถัดไป' where id = $1`,
    [id, plan.allocated, plan.remainder]
  );
  await audit({ actor: me.username, action: 'repropose_partial', entity: 'allocation_draft',
                entityId: id, after: { allocated: plan.allocated, remainder: plan.remainder } });
  revalidatePath('/allocations');
}

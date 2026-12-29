import 'server-only';
import { q, q1 } from './db';
import { allocateFifo, type OpenInvoice } from './allocate';
import { audit } from './audit';
import { enqueueReceipt } from './jobs';

export type DraftOutcome = {
  draftId: string | null;
  mode: string;
  allocated: number;
  remainder: number;
  lines: number;
  autoConfirmed: boolean;
  note?: string;
};

/**
 * Turn an accepted slip into provisional credit and a proposed allocation.
 *
 * Two separate things happen, in this order and for a reason:
 *
 * 1. Provisional credit is issued immediately. The customer's limit should
 *    come back the moment we believe the money arrived, not when accounting
 *    gets round to keying the receipt. It is reversed once Vansale's own
 *    figure includes the payment, so it never double-counts.
 * 2. A draft allocation is PROPOSED. It changes nothing in Vansale.
 */
export async function draftForSlip(
  slipId: string,
  companyId: string,
  amount: number,
  actor: string,
  /** Invoices the customer named. Their choice overrides oldest-first. */
  only?: string[]
): Promise<DraftOutcome> {
  const company = await q1<{ allocation_mode: string; vansale_customer_code: string }>(
    `select allocation_mode, vansale_customer_code from fleet_companies where id = $1`,
    [companyId]
  );
  const mode = company?.allocation_mode ?? 'CONFIRM';

  // Provisional credit first: it is what unblocks the customer at the pump.
  await q(
    `insert into provisional_credits (company_id, amount, slip_reference, slip_id)
     select $1, $2, (select trans_ref from payment_slips where id = $3), $3
     on conflict (slip_id) where slip_id is not null do nothing`,
    [companyId, amount, slipId]
  );

  if (mode === 'MANUAL') {
    return {
      draftId: null, mode, allocated: 0, remainder: amount, lines: 0, autoConfirmed: false,
      note: 'บริษัทนี้ตั้งเป็นบัญชีตัดเอง ระบบจึงไม่เสนอการตัดบิล',
    };
  }

  const open = await q<OpenInvoice>(
    `select document_no, outstanding::float8 as outstanding, doc_date::text as doc_date, overdue_days
     from vansale_invoices
     where customer_code = $1 and outstanding > 0`,
    [company!.vansale_customer_code]
  );
  const plan = allocateFifo(amount, open, only && only.length > 0 ? { only } : {});

  const autoConfirmed = mode === 'AUTO';
  const draft = await q1<{ id: string }>(
    `insert into allocation_drafts
       (slip_id, company_id, amount, allocated, remainder, mode, status, confirmed_by, confirmed_at)
     values ($1,$2,$3,$4,$5,$6::alloc_mode,$7::draft_status,$8,$9)
     returning id`,
    [
      slipId, companyId, amount, plan.allocated, plan.remainder, mode,
      autoConfirmed ? 'CONFIRMED' : 'DRAFT',
      autoConfirmed ? 'auto' : null,
      autoConfirmed ? new Date().toISOString() : null,
    ]
  );

  if (plan.lines.length > 0) {
    await q(
      `insert into allocation_lines (draft_id, document_no, amount, outstanding_before, partial)
       select $1, * from unnest($2::text[], $3::numeric[], $4::numeric[], $5::bool[])`,
      [
        draft!.id,
        plan.lines.map((l) => l.document_no),
        plan.lines.map((l) => l.amount),
        plan.lines.map((l) => l.outstanding_before),
        plan.lines.map((l) => l.partial),
      ]
    );
  }
  await q(`update provisional_credits set draft_id = $1 where slip_id = $2`, [draft!.id, slipId]);

  // An AUTO company skips the confirm screen, so this is the only place its
  // draft can reach the bot's queue. Without this line AUTO customers would
  // have their receipts silently left for someone to key by hand, which is
  // the opposite of what AUTO means.
  if (autoConfirmed && plan.lines.length > 0) await enqueueReceipt(draft!.id);
  await audit({
    actor, action: 'draft', entity: 'allocation_draft', entityId: draft!.id,
    after: { amount, allocated: plan.allocated, remainder: plan.remainder, mode },
  });

  return {
    draftId: draft!.id, mode,
    allocated: plan.allocated, remainder: plan.remainder,
    lines: plan.lines.length, autoConfirmed,
    note: open.length === 0 ? 'ยังไม่มีบิลค้างของบริษัทนี้ในระบบ — นำเข้าบิลจาก Vansale ก่อน' : undefined,
  };
}

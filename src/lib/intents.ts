import { q, q1 } from './db';
import { promptPayPayload } from './promptpay';
import { payee } from './promptpay-config';
import { invoicesByDocs, openInvoices } from './portal-data';

export const INTENT_MINUTES = 60;

/**
 * Thrown when db/013 has not been run yet.
 *
 * Postgres raises 42P01 for a missing relation. Left alone it surfaces to the
 * customer as "Application error: a server-side exception has occurred", which
 * tells them nothing and tells the admin nothing either. The one person who
 * can fix it needs to be told the one thing to do, so this is caught and
 * turned into that sentence wherever it can reach a screen.
 */
export class IntentsNotInstalled extends Error {
  constructor() { super('payment_intents table is missing: run /setup'); }
}

const isMissingTable = (e: unknown) =>
  typeof e === 'object' && e !== null && (e as { code?: string }).code === '42P01';

async function guarded<T>(fn: () => Promise<T>): Promise<T> {
  try { return await fn(); } catch (e) {
    if (isMissingTable(e)) throw new IntentsNotInstalled();
    throw e;
  }
}

export type Intent = {
  id: string; reference: string; company_id: string; amount: string;
  doc_numbers: string[]; skip_reason: string | null; status: string;
  payee_label: string; payee_is_real: boolean; qr_payload: string;
  paid_amount: string | null; created_at: string; expires_at: string;
  settled_at: string | null; is_live: boolean; is_stale: boolean; seconds_left: number;
};

/** Marks anything past its hour as expired. Cheap, and called before every read. */
async function sweep(companyId: string) {
  await q(
    `update payment_intents set status = 'EXPIRED'
      where company_id = $1 and status = 'AWAITING' and expires_at <= now()`,
    [companyId]
  );
}

export async function liveIntent(companyId: string): Promise<Intent | null> {
  return guarded(async () => {
    await sweep(companyId);
    return (
      (await q1<Intent>(
        `select * from payment_intent_view where company_id = $1 and is_live limit 1`,
        [companyId]
      )) ?? null
    );
  });
}

export async function intentHistory(companyId: string, limit = 20) {
  return q<Intent>(
    `select * from payment_intent_view where company_id = $1
      order by created_at desc limit $2`,
    [companyId, limit]
  );
}

export type CreateResult =
  | { ok: true; intent: Intent }
  | { ok: false; message: string; detail?: string };

/**
 * Fixes an amount against named invoices.
 *
 * The amount is summed from the database, never from the form: a page that can
 * post its own total is a page that can post 1 baht against a 100,000 baht bill.
 */
export async function createIntent(
  companyId: string,
  docs: string[],
  skipReason: string,
  by: string
): Promise<CreateResult> {
  if (docs.length === 0) return { ok: false, message: 'ยังไม่ได้เลือกบิลที่จะชำระ' };

  const chosen = await invoicesByDocs(companyId, docs);
  if (chosen.length !== docs.length) {
    return { ok: false, message: 'บางบิลที่เลือกไม่ถูกต้องหรือชำระไปแล้ว กรุณาโหลดหน้าใหม่' };
  }

  // An overdue bill left unticked needs a reason, same as before: letting a
  // customer quietly pay newer bills while an older one ages is how a debt
  // turns into a dispute.
  const picked = new Set(docs);
  const skipped = (await openInvoices(companyId))
    .filter((i) => i.overdue_days > 0 && !picked.has(i.document_no))
    .map((i) => i.document_no);
  if (skipped.length > 0 && skipReason.trim().length < 3) {
    return {
      ok: false,
      message: 'มีบิลที่เกินกำหนดแล้วยังไม่ได้เลือก',
      detail: 'กรุณาระบุเหตุผล หรือเลือกบิล ' + skipped.join(', ') + ' ด้วย',
    };
  }

  const amount = Math.round(chosen.reduce((s, i) => s + Number(i.outstanding), 0) * 100) / 100;
  if (!(amount > 0)) return { ok: false, message: 'ยอดรวมเป็นศูนย์ ไม่มีอะไรต้องชำระ' };

  // Checked before the QR is built, so a missing table is reported as a setup
  // problem rather than after the customer has committed to an amount.
  try {
    await q(`select 1 from payment_intents limit 1`);
  } catch (e) {
    if (isMissingTable(e)) {
      return {
        ok: false,
        message: 'ระบบยังติดตั้งตารางใบแจ้งชำระไม่ครบ',
        detail: 'แจ้งผู้ดูแลระบบให้เปิดหน้า /setup แล้วกดรันอัปเดตฐานข้อมูล จากนั้นลองใหม่อีกครั้ง',
      };
    }
    throw e;
  }

  const who = payee();
  const qr = promptPayPayload(who.payee, amount);

  // Replacing an earlier request rather than stacking a second one beside it.
  await q(
    `update payment_intents set status = 'CANCELLED'
      where company_id = $1 and status = 'AWAITING'`,
    [companyId]
  );

  const row = await q1<{ reference: string }>(
    `insert into payment_intents
       (reference, company_id, amount, doc_numbers, skip_reason,
        payee_label, payee_is_real, qr_payload, created_by, expires_at)
     values ('PAY' || to_char(now() at time zone 'Asia/Bangkok','YYMMDD')
                   || lpad(nextval('payment_intent_ref_seq')::text, 4, '0'),
             $1, $2, $3, $4, $5, $6, $7, $8, now() + ($9 || ' minutes')::interval)
     returning reference`,
    [companyId, amount, docs, skipReason.trim() || null,
     who.label, who.isReal, qr, by, String(INTENT_MINUTES)]
  );

  const intent = await q1<Intent>(`select * from payment_intent_view where reference = $1`,
    [row!.reference]);
  return { ok: true, intent: intent! };
}

export async function cancelIntent(companyId: string, reference: string) {
  await q(
    `update payment_intents set status = 'CANCELLED'
      where company_id = $1 and reference = $2 and status = 'AWAITING'`,
    [companyId, reference]
  );
}

export async function settleIntent(reference: string, slipId: string, paid: number) {
  await q(
    `update payment_intents
        set status = 'PAID', slip_id = $2, paid_amount = $3, settled_at = now()
      where reference = $1 and status = 'AWAITING'`,
    [reference, slipId, paid]
  );
}

/**
 * The request just settled, if there is one.
 *
 * Without this the payment page redirects away the instant the intent stops
 * being live, which is the same instant the payment succeeds - so the customer
 * is bounced back to the bill list and never sees that their money landed.
 * Paying and being shown nothing is the one outcome that makes people pay
 * twice.
 */
export async function recentlySettled(companyId: string): Promise<Intent | null> {
  return guarded(async () =>
    (await q1<Intent>(
      `select * from payment_intent_view
        where company_id = $1 and status = 'PAID'
          and settled_at > now() - interval '15 minutes'
        order by settled_at desc limit 1`,
      [companyId]
    )) ?? null
  );
}

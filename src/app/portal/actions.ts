'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { q1 } from '@/lib/db';
import { audit } from '@/lib/audit';
import { portalLogin, portalLogout, requirePortalUser, canPay } from '@/lib/portal-auth';
import { verifySlip, sha256, isMock } from '@/lib/easyslip';
import { runGuards } from '@/lib/slip-guards';
import { liveIntent, createIntent, cancelIntent, settleIntent } from '@/lib/intents';
import { draftForSlip } from '@/lib/allocation-db';

export async function login(_prev: string | null, fd: FormData): Promise<string | null> {
  const u = String(fd.get('username') ?? '');
  const p = String(fd.get('password') ?? '');
  if (!u || !p) return 'กรุณากรอกชื่อผู้ใช้และรหัสผ่าน';
  const ua = (await headers()).get('user-agent') ?? undefined;
  const res = await portalLogin(u, p, ua);
  if (!res.ok) return res.error;
  redirect('/portal');
}

export async function logout() {
  await portalLogout();
  redirect('/portal/login');
}

export type StartState = { message: string; detail?: string } | null;

/**
 * Step 1 of 2. The customer names the bills; the server fixes the amount and
 * mints the QR. Nothing has moved yet.
 */
export async function startPayment(_prev: StartState, fd: FormData): Promise<StartState> {
  const me = await requirePortalUser();
  if (!canPay(me)) return { message: 'บัญชีนี้ดูได้อย่างเดียว ไม่สามารถแจ้งชำระได้' };

  const docs = fd.getAll('doc').map(String).filter(Boolean);
  const res = await createIntent(me.company_id, docs, String(fd.get('skip_reason') ?? ''),
                                 'portal:' + me.username);
  if (!res.ok) return { message: res.message, detail: res.detail };

  await audit({
    actor: 'portal:' + me.username, action: 'intent_created', entity: 'payment_intent',
    entityId: res.intent.reference,
    after: { amount: res.intent.amount, docs, companyId: me.company_id },
  });
  revalidatePath('/portal/pay');
  redirect('/portal/pay');
}

export async function abandonPayment() {
  const me = await requirePortalUser();
  const live = await liveIntent(me.company_id);
  if (live) {
    await cancelIntent(me.company_id, live.reference);
    await audit({
      actor: 'portal:' + me.username, action: 'intent_cancelled', entity: 'payment_intent',
      entityId: live.reference, after: { companyId: me.company_id },
    });
  }
  revalidatePath('/portal/invoices');
  redirect('/portal/invoices');
}

export type PayState = {
  ok: boolean; message: string; detail?: string; amount?: number;
} | null;

/**
 * Step 2 of 2. The slip is checked against the amount the customer already
 * committed to, so a mismatch is caught here rather than by accounting a week
 * later. Over is accepted and carried; short is refused.
 */
export async function submitPayment(_prev: PayState, fd: FormData): Promise<PayState> {
  const me = await requirePortalUser();
  if (!canPay(me)) return { ok: false, message: 'บัญชีนี้ดูได้อย่างเดียว ไม่สามารถแจ้งชำระได้' };

  const intent = await liveIntent(me.company_id);
  if (!intent) {
    return {
      ok: false,
      message: 'ใบแจ้งชำระหมดอายุหรือถูกยกเลิกแล้ว',
      detail: 'กรุณากลับไปเลือกบิลและสร้าง QR ใหม่ ยอดอาจเปลี่ยนไปถ้ามีบิลใหม่เข้ามา',
    };
  }

  const file = fd.get('slip');
  if (!(file instanceof File) || file.size === 0) return { ok: false, message: 'ยังไม่ได้แนบสลิป' };
  if (file.size > 8 * 1024 * 1024) return { ok: false, message: 'ไฟล์ใหญ่เกิน 8 MB' };

  const bytes = Buffer.from(await file.arrayBuffer());
  const verified = await verifySlip({ bytes, name: file.name });
  if (!verified.ok) return { ok: false, message: 'ตรวจสลิปไม่สำเร็จ', detail: verified.error };

  const data = verified.data;
  const want = Number(intent.amount);
  const got = Number(data.amount);

  // Compared in satang. Float baht would let 103249.995 read as a full payment.
  const shortfall = Math.round(want * 100) - Math.round(got * 100);
  const baht = (n: number) => (n / 100).toLocaleString('th-TH', { minimumFractionDigits: 2 });

  const guard = await runGuards(data);
  const underpaid = shortfall > 0;
  const ok = guard.ok && !underpaid;
  const reason = !guard.ok
    ? guard.reason + (guard.detail ? ' — ' + guard.detail : '')
    : underpaid
      ? 'ยอดโอนน้อยกว่ายอดในใบแจ้งชำระ ' + baht(shortfall) + ' บาท'
      : null;

  let slipId: string | null = null;
  try {
    const ins = await q1<{ id: string }>(
      `insert into payment_slips (
         trans_ref, company_id, amount, slip_datetime,
         sender_name, sender_bank, receiver_name, receiver_bank, receiver_masked,
         bank_account_id, image_sha256, image_name, verifier, raw, status,
         reject_reason, submitted_by)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
       returning id`,
      [
        data.transRef, me.company_id, data.amount, data.dateTime,
        data.senderName, data.senderBank, data.receiverName, data.receiverBank, data.receiverMasked,
        guard.ok ? guard.bankAccountId : null,
        sha256(bytes), file.name.slice(0, 200), verified.verifier,
        JSON.stringify(data.raw), ok ? 'ACCEPTED' : 'REJECTED', reason,
        'portal:' + me.username,
      ]
    );
    slipId = ins?.id ?? null;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/duplicate key/i.test(msg)) {
      return { ok: false, message: 'สลิปนี้ถูกส่งเข้ามาแล้ว', detail: 'เลขอ้างอิง ' + data.transRef };
    }
    throw err;
  }

  await audit({
    actor: 'portal:' + me.username, action: ok ? 'accepted' : 'rejected', entity: 'payment_slip',
    entityId: data.transRef,
    after: { expected: want, paid: got, reference: intent.reference,
             docs: intent.doc_numbers, companyId: me.company_id },
  });

  if (underpaid) {
    revalidatePath('/portal/pay');
    return {
      ok: false,
      message: 'ยอดโอนไม่ครบ ขาดอีก ' + baht(shortfall) + ' บาท',
      detail:
        'ใบแจ้งชำระนี้เป็นยอด ' + Number(want).toLocaleString('th-TH', { minimumFractionDigits: 2 }) +
        ' บาท แต่สลิปที่แนบมาเป็นยอด ' + got.toLocaleString('th-TH', { minimumFractionDigits: 2 }) +
        ' บาท ระบบตัดบิลเต็มใบเท่านั้น จึงยังไม่คืนวงเงินให้ ' +
        'ถ้าโอนเพิ่มแล้วกรุณาแนบสลิปใบใหม่ หรือติดต่อฝ่ายบัญชีถ้าต้องการชำระบางส่วน',
    };
  }
  if (!guard.ok) {
    revalidatePath('/portal/pay');
    return { ok: false, message: guard.reason, detail: guard.detail };
  }

  await settleIntent(intent.reference, slipId!, got);
  const out = await draftForSlip(slipId!, me.company_id, got, 'portal:' + me.username,
                                 intent.doc_numbers);
  revalidatePath('/portal');
  revalidatePath('/portal/invoices');
  revalidatePath('/portal/pay');
  revalidatePath('/portal/payments');

  const over = Math.round(got * 100) - Math.round(want * 100);
  return {
    ok: true,
    message: 'รับสลิปแล้ว' + (isMock() ? ' (โหมดจำลอง)' : ''),
    amount: got,
    detail:
      'วงเงินของบริษัทถูกปรับให้ทันที · ' +
      (out.lines > 0 ? `ส่งให้บัญชีตรวจการตัด ${out.lines} บิล` : 'ส่งให้บัญชีตรวจสอบ') +
      (over > 0 ? ` · โอนเกินมา ${baht(over)} บาท เก็บเป็นเครดิตไว้ตัดบิลถัดไป` : ''),
  };
}

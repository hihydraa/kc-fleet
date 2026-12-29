'use server';

import { revalidatePath } from 'next/cache';
import { q1 } from '@/lib/db';
import { audit } from '@/lib/audit';
import { requireEditor } from '@/lib/auth';
import { markExpressKeyed } from '@/lib/express';
import { draftForSlip } from '@/lib/allocation-db';

export type ExpressState = { ok: boolean; message: string } | null;

export async function confirmExpress(_prev: ExpressState, fd: FormData): Promise<ExpressState> {
  const me = await requireEditor();
  const id = String(fd.get('draft_id') ?? '');
  const ref = String(fd.get('express_ref') ?? '').trim();
  if (!ref) return { ok: false, message: 'กรุณากรอกเลขที่เอกสารจาก Express' };

  const done = await markExpressKeyed(id, ref, String(fd.get('note') ?? ''), me.username);
  if (!done) {
    return { ok: false, message: 'รายการนี้ถูกบันทึกไปแล้ว — กดโหลดหน้าใหม่เพื่อดูสถานะล่าสุด' };
  }
  await audit({ actor: me.username, action: 'express_keyed', entity: 'allocation_draft',
                entityId: id, after: { expressRef: ref } });
  revalidatePath('/express');
  return { ok: true, message: 'บันทึกแล้ว อ้างอิง ' + ref };
}

export type ManualState = { ok: boolean; message: string; detail?: string } | null;

/**
 * Money that arrived the old way: the customer rang accounting and
 * transferred, with no portal and no slip upload.
 *
 * Goes through the same payment_slips table and the same allocation code as a
 * portal payment on purpose. A parallel path for "payments we typed in
 * ourselves" would be a second set of rules to keep in step, and the day the
 * two disagree is the day the customer's balance depends on how they paid.
 */
export async function recordManualPayment(_prev: ManualState, fd: FormData): Promise<ManualState> {
  const me = await requireEditor();
  const companyId = String(fd.get('company_id') ?? '');
  const amount = Number(fd.get('amount'));
  const ref = String(fd.get('trans_ref') ?? '').trim();
  const when = String(fd.get('paid_at') ?? '').trim();
  const bankAccountId = String(fd.get('bank_account_id') ?? '').trim();
  const note = String(fd.get('note') ?? '').trim();

  if (!companyId) return { ok: false, message: 'ยังไม่ได้เลือกบริษัท' };
  if (!(amount > 0)) return { ok: false, message: 'ยอดเงินไม่ถูกต้อง' };
  if (ref.length < 4) {
    return {
      ok: false,
      message: 'ต้องกรอกเลขอ้างอิงจากรายการเดินบัญชี',
      detail: 'เลขนี้คือสิ่งที่ทำให้ตามเงินก้อนนี้กลับไปที่ statement ได้ และเป็นตัวกันไม่ให้บันทึกซ้ำกับสลิปที่ลูกค้าแจ้งผ่าน portal',
    };
  }

  let slipId: string;
  try {
    const ins = await q1<{ id: string }>(
      `insert into payment_slips
         (trans_ref, company_id, amount, slip_datetime, bank_account_id,
          verifier, status, source, submitted_by, raw)
       values ($1,$2,$3, nullif($4,'')::timestamptz, nullif($5,'')::bigint,
               'manual', 'ACCEPTED', 'MANUAL', $6, $7::jsonb)
       returning id`,
      [ref, companyId, amount, when, bankAccountId, 'staff:' + me.username,
       JSON.stringify({ note: note || null, recordedBy: me.username })]
    );
    slipId = ins!.id;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/duplicate key/i.test(msg)) {
      return {
        ok: false,
        message: 'เลขอ้างอิงนี้มีอยู่ในระบบแล้ว',
        detail: 'เงินก้อนนี้อาจถูกบันทึกไปแล้ว หรือลูกค้าแจ้งผ่าน portal มาก่อนหน้านี้ ตรวจที่หน้าตรวจสลิปก่อนบันทึกซ้ำ',
      };
    }
    throw err;
  }

  const out = await draftForSlip(slipId, companyId, amount, 'staff:' + me.username);
  await audit({ actor: me.username, action: 'manual_payment', entity: 'payment_slip',
                entityId: ref, after: { companyId, amount, draftId: out.draftId } });

  revalidatePath('/express');
  revalidatePath('/allocations');
  revalidatePath('/slips');
  revalidatePath('/');
  return {
    ok: true,
    message: 'บันทึกการรับชำระแล้ว ' + amount.toLocaleString('th-TH', { minimumFractionDigits: 2 }) + ' บาท',
    detail: out.lines > 0
      ? `เสนอตัด ${out.lines} บิล` + (out.remainder > 0 ? ` เหลือเศษ ${out.remainder.toLocaleString('th-TH')} บาท` : '')
      : out.note ?? 'ยังไม่มีบิลให้ตัด',
  };
}

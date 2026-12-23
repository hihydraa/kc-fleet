'use server';

import { revalidatePath } from 'next/cache';
import { q1 } from '@/lib/db';
import { audit } from '@/lib/audit';
import { requireEditor } from '@/lib/auth';
import { verifySlip, sha256, isMock } from '@/lib/easyslip';
import { runGuards } from '@/lib/slip-guards';

export type SubmitState = {
  ok: boolean;
  message: string;
  detail?: string;
  amount?: number;
  transRef?: string;
} | null;

export async function submitSlip(_prev: SubmitState, fd: FormData): Promise<SubmitState> {
  const me = await requireEditor();
  const file = fd.get('slip');
  const companyId = String(fd.get('company_id') ?? '').trim() || null;

  if (!(file instanceof File) || file.size === 0) {
    return { ok: false, message: 'ยังไม่ได้เลือกไฟล์สลิป' };
  }
  if (file.size > 8 * 1024 * 1024) {
    return { ok: false, message: 'ไฟล์ใหญ่เกิน 8 MB' };
  }

  const bytes = Buffer.from(await file.arrayBuffer());
  const verified = await verifySlip({ bytes, name: file.name });

  if (!verified.ok) {
    return { ok: false, message: 'ตรวจสลิปไม่สำเร็จ', detail: verified.error };
  }

  const data = verified.data;
  const guard = await runGuards(data);

  // Both outcomes are recorded. A refused slip has to be explainable later.
  const status = guard.ok ? 'ACCEPTED' : 'REJECTED';
  const reason = guard.ok ? null : guard.reason + (guard.detail ? ' — ' + guard.detail : '');

  try {
    await q1(
      `insert into payment_slips (
         trans_ref, company_id, amount, slip_datetime,
         sender_name, sender_bank, receiver_name, receiver_bank, receiver_masked,
         bank_account_id, image_sha256, image_name, verifier, raw, status,
         reject_reason, submitted_by)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)`,
      [
        data.transRef, companyId, data.amount, data.dateTime,
        data.senderName, data.senderBank, data.receiverName, data.receiverBank, data.receiverMasked,
        guard.ok ? guard.bankAccountId : null,
        sha256(bytes), file.name.slice(0, 200), verified.verifier,
        JSON.stringify(data.raw), status, reason, me.username,
      ]
    );
  } catch (err) {
    // The unique index on trans_ref is the real duplicate guard, and it can
    // fire even when the check above passed, if two uploads race.
    const msg = err instanceof Error ? err.message : String(err);
    if (/duplicate key/i.test(msg)) {
      return { ok: false, message: 'สลิปนี้ถูกใช้ไปแล้ว', detail: 'เลขอ้างอิง ' + data.transRef };
    }
    throw err;
  }

  await audit({
    actor: me.username, action: status.toLowerCase(), entity: 'payment_slip',
    entityId: data.transRef,
    after: { amount: data.amount, verifier: verified.verifier, reason },
  });
  revalidatePath('/slips');

  if (!guard.ok) {
    return { ok: false, message: guard.reason, detail: guard.detail };
  }
  return {
    ok: true,
    message: 'สลิปผ่านการตรวจ' + (isMock() ? ' (โหมดจำลอง)' : ''),
    amount: data.amount,
    transRef: data.transRef,
    detail: 'ยังไม่ได้ตัดบิลและยังไม่ได้ออกวงเงินชั่วคราว — เป็นขั้นถัดไป',
  };
}

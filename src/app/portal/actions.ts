'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { q1 } from '@/lib/db';
import { audit } from '@/lib/audit';
import { portalLogin, portalLogout, requirePortalUser, canPay } from '@/lib/portal-auth';
import { verifySlip, sha256, isMock } from '@/lib/easyslip';
import { runGuards } from '@/lib/slip-guards';
import { invoicesByDocs, openInvoices } from '@/lib/portal-data';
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

export type PayState = {
  ok: boolean; message: string; detail?: string; amount?: number;
} | null;

export async function submitPayment(_prev: PayState, fd: FormData): Promise<PayState> {
  const me = await requirePortalUser();
  if (!canPay(me)) return { ok: false, message: 'บัญชีนี้ดูได้อย่างเดียว ไม่สามารถแจ้งชำระได้' };

  const docs = fd.getAll('doc').map(String).filter(Boolean);
  if (docs.length === 0) return { ok: false, message: 'ยังไม่ได้เลือกบิลที่จะชำระ' };

  // Re-read the invoices server-side. The amount comes from the database, not
  // from anything the page posted, and only invoices of THIS company resolve.
  const chosen = await invoicesByDocs(me.company_id, docs);
  if (chosen.length !== docs.length) {
    return { ok: false, message: 'บางบิลที่เลือกไม่ถูกต้องหรือชำระไปแล้ว กรุณาโหลดหน้าใหม่' };
  }

  // An overdue invoice left unticked needs a reason. Letting a customer quietly
  // pay newer bills while an older one ages is how a debt becomes a dispute,
  // and the reason is what accounting reads when deciding whether to accept it.
  const skipReason = String(fd.get('skip_reason') ?? '').trim();
  const picked = new Set(docs);
  const skippedOverdue = (await openInvoices(me.company_id))
    .filter((i) => i.overdue_days > 0 && !picked.has(i.document_no))
    .map((i) => i.document_no);
  if (skippedOverdue.length > 0 && skipReason.length < 3) {
    return {
      ok: false,
      message: 'มีบิลที่เกินกำหนดแล้วยังไม่ได้เลือก',
      detail: 'กรุณาระบุเหตุผล หรือเลือกบิล ' + skippedOverdue.join(', ') + ' ด้วย',
    };
  }

  const file = fd.get('slip');
  if (!(file instanceof File) || file.size === 0) return { ok: false, message: 'ยังไม่ได้แนบสลิป' };
  if (file.size > 8 * 1024 * 1024) return { ok: false, message: 'ไฟล์ใหญ่เกิน 8 MB' };

  const bytes = Buffer.from(await file.arrayBuffer());
  const verified = await verifySlip({ bytes, name: file.name });
  if (!verified.ok) return { ok: false, message: 'ตรวจสลิปไม่สำเร็จ', detail: verified.error };

  const data = verified.data;
  const guard = await runGuards(data);
  const status = guard.ok ? 'ACCEPTED' : 'REJECTED';
  const reason = guard.ok ? null : guard.reason + (guard.detail ? ' — ' + guard.detail : '');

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
        JSON.stringify(data.raw), status, reason, 'portal:' + me.username,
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
    actor: 'portal:' + me.username, action: status.toLowerCase(), entity: 'payment_slip',
    entityId: data.transRef,
    after: { amount: data.amount, docs, skippedOverdue, skipReason: skipReason || null,
             companyId: me.company_id },
  });

  if (!guard.ok) {
    revalidatePath('/portal/payments');
    return { ok: false, message: guard.reason, detail: guard.detail };
  }

  const out = await draftForSlip(slipId!, me.company_id, data.amount, 'portal:' + me.username, docs);
  revalidatePath('/portal');
  revalidatePath('/portal/invoices');
  revalidatePath('/portal/payments');

  return {
    ok: true,
    message: 'รับสลิปแล้ว' + (isMock() ? ' (โหมดจำลอง)' : ''),
    amount: data.amount,
    detail:
      'วงเงินของบริษัทถูกปรับให้ทันที · ' +
      (out.lines > 0
        ? `ส่งให้บัญชีตรวจการตัด ${out.lines} บิล`
        : 'ส่งให้บัญชีตรวจสอบ') +
      (out.remainder > 0 ? ` · เหลือ ${out.remainder.toLocaleString('th-TH')} บาท` : ''),
  };
}

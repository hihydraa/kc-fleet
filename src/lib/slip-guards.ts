import 'server-only';
import { q, q1 } from './db';
import type { SlipData } from './easyslip';

export type GuardFailure = { reason: string; detail?: string };

/**
 * The four checks a slip must pass before it can become credit.
 *
 * Each one exists because of a specific way money could be claimed that was
 * never received. They run in order of how cheap they are to check.
 */
export async function runGuards(
  data: SlipData,
  opts: { maxAgeDays?: number } = {}
): Promise<{ ok: true; bankAccountId: number } | { ok: false } & GuardFailure> {
  // 1. The same slip must never be usable twice. Our own unique index is the
  //    real guard; the verifier's duplicate flag is only a hint.
  const seen = await q1<{ id: string; created_at: string; status: string }>(
    `select id, created_at, status from payment_slips where trans_ref = $1`,
    [data.transRef]
  );
  if (seen) {
    return {
      ok: false,
      reason: 'สลิปนี้ถูกใช้ไปแล้ว',
      detail: 'ส่งเข้ามาครั้งแรกเมื่อ ' + new Date(seen.created_at).toLocaleString('th-TH'),
    };
  }

  // 2. The money must have landed in an account KCP controls. Without this a
  //    transfer to anyone at all could be presented as a payment.
  if (!data.receiverMasked) {
    return { ok: false, reason: 'อ่านบัญชีปลายทางจากสลิปไม่ได้' };
  }
  const digits = (s: string) => s.replace(/\D/g, '');
  const got = digits(data.receiverMasked);
  const accounts = await q<{ id: string; masked_account: string; last4: string | null; bank_name: string }>(
    `select id, masked_account, last4, bank_name from bank_accounts where active`
  );
  const hit = accounts.find((a) => {
    const want = digits(a.masked_account);
    if (want && got && want === got) return true;
    return Boolean(a.last4 && got.endsWith(a.last4));
  });
  if (!hit) {
    return {
      ok: false,
      reason: 'บัญชีปลายทางไม่อยู่ในรายการบัญชีรับเงินของ KCP',
      detail: 'สลิปโอนเข้า ' + data.receiverMasked,
    };
  }

  // 3. Amount comes from the slip, never from what someone typed, and must be
  //    a real amount.
  if (!(data.amount > 0)) {
    return { ok: false, reason: 'ยอดเงินในสลิปไม่ถูกต้อง' };
  }

  // 4. An old slip is usually one already settled by other means, being
  //    presented again for fresh credit.
  const maxAge = opts.maxAgeDays ?? 7;
  if (data.dateTime) {
    const ageDays = (Date.now() - new Date(data.dateTime).getTime()) / 86_400_000;
    if (ageDays > maxAge) {
      return {
        ok: false,
        reason: `สลิปเก่ากว่า ${maxAge} วัน`,
        detail: 'วันที่ในสลิป ' + new Date(data.dateTime).toLocaleString('th-TH'),
      };
    }
    if (ageDays < -1) {
      return { ok: false, reason: 'วันที่ในสลิปเป็นอนาคต' };
    }
  }

  return { ok: true, bankAccountId: Number(hit.id) };
}

/** True while any dummy account is still active — the whitelist is not real yet. */
export async function whitelistIsDummy(): Promise<boolean> {
  const row = await q1<{ n: string }>(
    `select count(*) as n from bank_accounts where active and is_dummy`
  );
  return Number(row?.n ?? 0) > 0;
}

import 'server-only';
import { createHash } from 'node:crypto';

/**
 * Slip verification.
 *
 * Runs on the server only. The browser must never hold the EasySlip key - the
 * earlier experiment in the easyslip repo sent it straight from the page,
 * which is exactly what this replaces.
 *
 * With no key configured the module runs in MOCK mode, so the whole payment
 * path can be exercised before the key and the real bank accounts exist. Mock
 * results are derived from the file's own hash, so the same file always gives
 * the same answer and a second upload of it is a genuine duplicate.
 */

export type SlipData = {
  transRef: string;
  amount: number;
  dateTime: string | null;
  senderName: string | null;
  senderBank: string | null;
  receiverName: string | null;
  receiverBank: string | null;
  receiverMasked: string | null;
  raw: unknown;
};

export type VerifyResult =
  | { ok: true; verifier: 'easyslip' | 'mock'; data: SlipData }
  | { ok: false; verifier: 'easyslip' | 'mock'; error: string };

export const isMock = () => !process.env.EASYSLIP_API_KEY;

const str = (v: unknown): string | null =>
  typeof v === 'string' && v.trim() ? v.trim() : null;

const pickAccount = (side: unknown): { name: string | null; bank: string | null; masked: string | null } => {
  const s = (side ?? {}) as Record<string, unknown>;
  const account = (s.account ?? {}) as Record<string, unknown>;
  const bank = (s.bank ?? {}) as Record<string, unknown>;
  const name = (account.name ?? {}) as Record<string, unknown>;
  return {
    name: str(name.th) ?? str(name.en) ?? str(account.name),
    bank: str(bank.name) ?? str(bank.short) ?? str(bank.id),
    masked: str(account.value) ?? str((account.bank as Record<string, unknown>)?.account),
  };
};

export async function verifySlip(file: { bytes: Buffer; name: string }): Promise<VerifyResult> {
  const sha = createHash('sha256').update(file.bytes).digest('hex');

  if (isMock()) {
    // Deterministic fake: same file, same answer. The amount is derived from
    // the hash so different test files produce different amounts.
    const amount = 1000 + (parseInt(sha.slice(0, 6), 16) % 90000) / 100 * 10;
    return {
      ok: true,
      verifier: 'mock',
      data: {
        transRef: 'MOCK' + sha.slice(0, 16).toUpperCase(),
        amount: Math.round(amount * 100) / 100,
        dateTime: new Date().toISOString(),
        senderName: 'ผู้โอนจำลอง',
        senderBank: 'กสิกรไทย',
        receiverName: 'บจก. เคซี ปิโตรเลียม (ตัวอย่าง)',
        receiverBank: 'กสิกรไทย',
        receiverMasked: 'xxx-x-x1234-x',
        raw: { mock: true, sha256: sha, file: file.name },
      },
    };
  }

  const form = new FormData();
  form.append('file', new Blob([new Uint8Array(file.bytes)]), file.name);

  let res: Response;
  try {
    res = await fetch('https://api.easyslip.com/api/v1/verify', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + process.env.EASYSLIP_API_KEY },
      body: form,
    });
  } catch (err) {
    return { ok: false, verifier: 'easyslip', error: 'ติดต่อ EasySlip ไม่ได้: ' + String(err) };
  }

  let json: Record<string, unknown>;
  try {
    json = (await res.json()) as Record<string, unknown>;
  } catch {
    return { ok: false, verifier: 'easyslip', error: 'EasySlip ตอบกลับมาไม่ใช่ JSON (HTTP ' + res.status + ')' };
  }
  if (!res.ok) {
    return {
      ok: false,
      verifier: 'easyslip',
      error: str(json.message) ?? ('EasySlip ปฏิเสธ (HTTP ' + res.status + ')'),
    };
  }

  const d = (json.data ?? {}) as Record<string, unknown>;
  const transRef = str(d.transRef) ?? str(d.ref);
  const amountObj = (d.amount ?? {}) as Record<string, unknown>;
  const amount = Number(amountObj.amount ?? d.amount ?? 0);

  if (!transRef) {
    return { ok: false, verifier: 'easyslip', error: 'EasySlip ไม่ได้ส่งเลขอ้างอิงรายการมา' };
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    return { ok: false, verifier: 'easyslip', error: 'อ่านยอดเงินจากสลิปไม่ได้' };
  }

  const sender = pickAccount(d.sender);
  const receiver = pickAccount(d.receiver);

  return {
    ok: true,
    verifier: 'easyslip',
    data: {
      transRef,
      amount,
      dateTime: str(d.date) ?? str(d.dateTime),
      senderName: sender.name, senderBank: sender.bank,
      receiverName: receiver.name, receiverBank: receiver.bank,
      receiverMasked: receiver.masked,
      raw: json,
    },
  };
}

export const sha256 = (b: Buffer) => createHash('sha256').update(b).digest('hex');

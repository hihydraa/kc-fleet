/**
 * PromptPay QR payloads (EMVCo Merchant-Presented Mode).
 *
 * The payload is a run of tag-length-value triples, ending in a CRC over
 * everything before it. Getting the CRC or a single length wrong produces a QR
 * that scans fine and then fails inside the banking app with no useful error,
 * so every length here is derived from the value, never typed.
 *
 * This is written from the published EMVCo/ITMX structure. It has NOT been
 * scanned with a real banking app in this workspace: do that once with a small
 * amount before the first customer sees it.
 */

/** CRC-16/CCITT-FALSE: poly 0x1021, init 0xFFFF, no reflection, no final xor. */
export function crc16(input: string): number {
  let crc = 0xffff;
  for (const byte of Buffer.from(input, 'utf8')) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc;
}

/** One tag-length-value triple. Length is always the value's own length. */
const tlv = (tag: string, value: string) =>
  tag + String(value.length).padStart(2, '0') + value;

export type Payee =
  | { kind: 'mobile'; value: string }   // 0812345678
  | { kind: 'natid'; value: string }    // 13-digit national or tax ID
  | { kind: 'ewallet'; value: string }; // 15-digit e-wallet ID

/** The target as ITMX wants it: a phone becomes 0066 + the number less its 0. */
export function payeeTlv(payee: Payee): string {
  const digits = payee.value.replace(/\D/g, '');
  if (payee.kind === 'mobile') {
    if (digits.length !== 10) throw new Error('เบอร์พร้อมเพย์ต้องมี 10 หลัก');
    return tlv('01', '0066' + digits.slice(1));
  }
  if (payee.kind === 'natid') {
    if (digits.length !== 13) throw new Error('เลขบัตร/เลขผู้เสียภาษีต้องมี 13 หลัก');
    return tlv('02', digits);
  }
  if (digits.length !== 15) throw new Error('เลข e-wallet ต้องมี 15 หลัก');
  return tlv('03', digits);
}

/**
 * A payload for one specific amount. Tag 01 is '12' (one-time) rather than
 * '11' (reusable): the amount belongs to a single payment request, and a
 * reusable code carrying a fixed amount invites paying the same bill twice.
 */
export function promptPayPayload(payee: Payee, amount: number): string {
  if (!(amount > 0) || !Number.isFinite(amount)) throw new Error('ยอดเงินไม่ถูกต้อง');
  if (amount > 99_999_999.99) throw new Error('ยอดเงินเกินที่ QR รองรับ');

  const body =
    tlv('00', '01') +
    tlv('01', '12') +
    tlv('29', tlv('00', 'A000000677010111') + payeeTlv(payee)) +
    tlv('53', '764') +                      // THB
    tlv('54', amount.toFixed(2)) +
    tlv('58', 'TH');

  const withCrcTag = body + '6304';
  return withCrcTag + crc16(withCrcTag).toString(16).toUpperCase().padStart(4, '0');
}

/** Reads a payload back into its tags, for tests and for support questions. */
export function parsePayload(payload: string): Record<string, string> {
  const out: Record<string, string> = {};
  let i = 0;
  while (i + 4 <= payload.length) {
    const tag = payload.slice(i, i + 2);
    const len = Number(payload.slice(i + 2, i + 4));
    if (!Number.isInteger(len)) throw new Error('ความยาวไม่ถูกต้องที่ tag ' + tag);
    out[tag] = payload.slice(i + 4, i + 4 + len);
    i += 4 + len;
  }
  return out;
}

export function payloadIsIntact(payload: string): boolean {
  if (payload.length < 8) return false;
  const body = payload.slice(0, -4);
  return body.slice(-4) === '6304' &&
    crc16(body).toString(16).toUpperCase().padStart(4, '0') === payload.slice(-4);
}

import type { Payee } from './promptpay';

/**
 * Whose PromptPay the QR pays into.
 *
 * Until PROMPTPAY_ID is set this returns a placeholder that is well-formed but
 * cannot route anywhere, and says so. A plausible-looking dummy would be worse
 * than no dummy: a real 08x number belongs to somebody, and a demo scan would
 * send a customer's money to a stranger.
 */
export function payee(): { payee: Payee; label: string; isReal: boolean } {
  const id = (process.env.PROMPTPAY_ID ?? '').replace(/\D/g, '');
  const name = process.env.PROMPTPAY_NAME || 'บจก. เคซี ปิโตรเลียม';
  if (!id) {
    return {
      payee: { kind: 'mobile', value: '0000000000' },
      label: 'ยังไม่ได้ตั้งค่าพร้อมเพย์ (ทดสอบระบบเท่านั้น)',
      isReal: false,
    };
  }
  const kind: Payee['kind'] = id.length === 13 ? 'natid' : id.length === 15 ? 'ewallet' : 'mobile';
  return { payee: { kind, value: id }, label: name, isReal: true };
}

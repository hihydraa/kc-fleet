export type CreditStatus = 'GREEN' | 'AMBER' | 'RED' | 'UNKNOWN';

export const STATUS_LABEL: Record<CreditStatus, string> = {
  GREEN: 'เติมได้',
  AMBER: 'ใกล้เต็มวงเงิน',
  RED: 'เกินวงเงิน',
  UNKNOWN: 'ยังไม่มีข้อมูล',
};

export const ALLOC_LABEL: Record<string, string> = {
  AUTO: 'ตัดอัตโนมัติ',
  CONFIRM: 'รอบัญชีคอนเฟิร์ม',
  MANUAL: 'บัญชีตัดเอง',
};

export const money = (v: string | number | null | undefined) =>
  v == null ? '—' : Number(v).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** How stale is the Vansale reading? The screen must never hide this. */
export function freshness(capturedAt: string | Date | null): { text: string; stale: boolean } {
  if (!capturedAt) return { text: 'ยังไม่เคยดึงข้อมูล', stale: true };
  const mins = Math.round((Date.now() - new Date(capturedAt).getTime()) / 60000);
  if (mins < 1) return { text: 'เมื่อครู่', stale: false };
  if (mins < 60) return { text: mins + ' นาทีที่แล้ว', stale: mins > 30 };
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return { text: hrs + ' ชั่วโมงที่แล้ว', stale: true };
  return { text: Math.round(hrs / 24) + ' วันที่แล้ว', stale: true };
}

'use server';

import { revalidatePath } from 'next/cache';
import { parseInvoiceExport } from '@/lib/vansale-parse';
import { saveInvoices } from '@/lib/invoices';
import { requireEditor } from '@/lib/auth';

export async function importInvoices(_prev: string | null, fd: FormData): Promise<string | null> {
  const me = await requireEditor();
  const raw = String(fd.get('csv') ?? '').trim();
  if (!raw) return 'ยังไม่ได้วางข้อมูล';

  const parsed = parseInvoiceExport(raw);
  if (!parsed.ok) {
    return parsed.error + ' — หัวตารางที่อ่านได้: ' + parsed.header.slice(0, 12).join(' | ');
  }
  const res = await saveInvoices(parsed.rows, 'paste', me.username);
  revalidatePath('/invoices');
  revalidatePath('/');

  const parts = [`นำเข้า ${res.saved} บิล จาก ${res.seen} แถว`];
  if (parsed.skipped) parts.push(`ข้าม ${parsed.skipped} แถวที่ไม่มีเลขที่เอกสาร`);
  if (res.unknownCodes.length) {
    parts.push(`รหัสลูกค้าที่ยังไม่มีในระบบ: ${res.unknownCodes.join(', ')}`);
  }
  return 'OK:' + parts.join(' · ');
}

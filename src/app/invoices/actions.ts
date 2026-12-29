'use server';

import { revalidatePath } from 'next/cache';
import { parseInvoiceExport } from '@/lib/vansale-parse';
import { saveInvoices } from '@/lib/invoices';
import { requireEditor, requireSuperadmin } from '@/lib/auth';
import { removeImportedBranch } from '@/lib/invoice-cleanup';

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

/**
 * Removing a branch's imported bills.
 *
 * Superadmin only, and the branch code has to be typed out rather than
 * clicked: this is the one control on the page that destroys data, and a
 * mis-click should not be enough to use it.
 */
export async function removeBranch(_prev: string | null, fd: FormData): Promise<string | null> {
  const me = await requireSuperadmin();
  const branch = String(fd.get('branch') ?? '').trim();
  const typed = String(fd.get('confirm') ?? '').trim();
  if (!branch) return 'ยังไม่ได้เลือกสาขา';
  if (typed !== branch) return `พิมพ์ "${branch}" ให้ตรงเพื่อยืนยัน`;

  const res = await removeImportedBranch(branch, me.username);
  revalidatePath('/invoices');
  revalidatePath('/');

  if (res.deleted === 0 && res.kept === 0) return `ไม่พบบิลของสาขา ${branch}`;
  const parts = [`ลบบิลของสาขา ${branch} ไป ${res.deleted} ใบ`];
  if (res.kept > 0) {
    parts.push(`เก็บไว้ ${res.kept} ใบ เพราะมีการตัดชำระผูกอยู่ ลบไม่ได้`);
  }
  return 'OK:' + parts.join(' · ');
}

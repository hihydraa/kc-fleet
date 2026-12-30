'use server';

import { revalidatePath } from 'next/cache';
import { requireEditor } from '@/lib/auth';
import { receiptTodo, ready, markKeyed } from '@/lib/vansale-receipt';

/**
 * Recorded after a person has uploaded the file and seen Vansale accept it.
 *
 * They type the number of rows Vansale reported. That number is checked
 * against what we are about to mark, because the failure that matters here is
 * silent: a file partly accepted would otherwise leave this system believing
 * every bill was keyed, and those bills would never appear on anyone's list
 * again.
 */
export async function confirmImported(_prev: string | null, fd: FormData): Promise<string | null> {
  const me = await requireEditor();
  const type = String(fd.get('type') ?? '') === 'SJ' ? 'SJ' : 'SI';
  const said = Number(String(fd.get('count') ?? '').trim());

  if (!Number.isInteger(said) || said < 0) return 'กรอกจำนวนรายการที่ Vansale แจ้งว่านำเข้าสำเร็จ';

  const rows = ready(await receiptTodo(), type);
  if (rows.length === 0) return 'ไม่มีรายการรอนำเข้าแล้ว';

  try {
    const res = await markKeyed(rows.map((r) => r.id), said, me.username);
    revalidatePath('/vansale');
    revalidatePath('/');
    return `OK:บันทึกแล้ว ${res.marked} รายการ · ชุดที่ ${res.batch}`;
  } catch (e) {
    return e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ';
  }
}

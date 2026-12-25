'use server';

import { revalidatePath } from 'next/cache';
import { audit } from '@/lib/audit';
import { requireEditor } from '@/lib/auth';
import { parseCreditExport } from '@/lib/vansale-parse';
import { saveCreditSnapshots } from '@/lib/credit-snapshots';

/**
 * Takes the "ส่งออกเครดิตคงเหลือ" export from Vansale, pasted as CSV or TSV
 * (copying straight out of Excel gives TSV). Shares its parser and save logic
 * with POST /api/vansale/credit, so the worker and this form never disagree
 * on what a row means.
 */
export async function importSnapshots(fd: FormData) {
  const me = await requireEditor();
  const raw = String(fd.get('csv') ?? '').trim();
  if (!raw) return;

  const parsed = parseCreditExport(raw);
  if (!parsed.ok) {
    await audit({ actor: me.username, action: 'import_failed', entity: 'credit_snapshot', after: { header: parsed.header } });
    revalidatePath('/credit');
    return;
  }

  await saveCreditSnapshots(parsed.rows, me.username);
  revalidatePath('/credit');
  revalidatePath('/');
}

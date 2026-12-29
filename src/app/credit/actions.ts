'use server';

import { revalidatePath } from 'next/cache';
import { audit } from '@/lib/audit';
import { requireEditor } from '@/lib/auth';
import { importCreditCsv } from '@/lib/credit-import';

/** The paste box on /credit. The parsing itself lives in lib/credit-import. */
export async function importSnapshots(fd: FormData) {
  const me = await requireEditor();
  const raw = String(fd.get('csv') ?? '').trim();
  if (!raw) return;

  const res = await importCreditCsv(raw, 'csv');
  if (!res.ok) {
    await audit({ actor: me.username, action: 'import_failed', entity: 'credit_snapshot',
                  after: { reason: res.reason, header: res.header } });
  } else {
    await audit({ actor: me.username, action: 'import', entity: 'credit_snapshot',
                  after: { rows: res.rows, imported: res.imported, unknownCodes: res.unknownCodes } });
  }
  revalidatePath('/credit');
  revalidatePath('/');
}

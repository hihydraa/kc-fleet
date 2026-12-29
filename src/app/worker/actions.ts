'use server';

import { revalidatePath } from 'next/cache';
import { q } from '@/lib/db';
import { audit } from '@/lib/audit';
import { requireSuperadmin } from '@/lib/auth';
import { setSetting } from '@/lib/settings';

/**
 * Only a superadmin moves the bot to LIVE.
 *
 * Going LIVE is the point at which software starts writing into the
 * accounting system of record. That is not a settings tweak.
 */
export async function setMode(fd: FormData) {
  const me = await requireSuperadmin();
  const mode = String(fd.get('mode')) === 'LIVE' ? 'LIVE' : 'SHADOW';
  await setSetting('worker_mode', mode, me.username);
  await audit({ actor: me.username, action: 'worker_mode', entity: 'system_settings',
                entityId: 'worker_mode', after: { mode } });
  revalidatePath('/worker');
}

export async function setEnabled(fd: FormData) {
  const me = await requireSuperadmin();
  const on = String(fd.get('enabled')) === 'on';
  await setSetting('worker_enabled', on ? 'on' : 'off', me.username);
  await audit({ actor: me.username, action: on ? 'worker_on' : 'worker_off',
                entity: 'system_settings', entityId: 'worker_enabled' });
  revalidatePath('/worker');
}

/** A job a person has been to look at in Vansale and settled by hand. */
export async function clearJob(fd: FormData) {
  const me = await requireSuperadmin();
  const id = String(fd.get('id'));
  const note = String(fd.get('note') ?? '').trim();
  await q(
    `update vansale_jobs set status = 'DONE', finished_at = now(),
       error = coalesce(error,'') || ' · ปิดด้วยมือโดย ' || $2 || coalesce(': ' || nullif($3,''), '')
     where id = $1 and status in ('NEEDS_CHECK','FAILED')`,
    [id, me.username, note]
  );
  await audit({ actor: me.username, action: 'job_cleared', entity: 'vansale_job',
                entityId: id, after: { note } });
  revalidatePath('/worker');
}

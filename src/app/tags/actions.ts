'use server';

import { revalidatePath } from 'next/cache';
import { q, q1 } from '@/lib/db';
import { audit } from '@/lib/audit';
import { requireEditor, requireUser } from '@/lib/auth';

const str = (fd: FormData, k: string) => String(fd.get(k) ?? '').trim();

/** Next EPC in the KCP-00001 series. Written onto the tag, then locked. */
export async function nextEpc(): Promise<string> {
  await requireUser();
  const prefix = process.env.EPC_PREFIX || 'KCP';
  const row = await q1<{ n: number }>(
    `select coalesce(max((substring(epc from '[0-9]+$'))::int), 0) + 1 as n
     from vehicle_tags where epc like $1`,
    [prefix + '-%']
  );
  return prefix + '-' + String(row?.n ?? 1).padStart(5, '0');
}

export async function bindTag(fd: FormData) {
  const me = await requireEditor();
  const vehicleId = str(fd, 'vehicle_id');
  const tid = str(fd, 'tid').toUpperCase();
  if (!vehicleId || !tid) return;

  // A TID that was ever bound to another vehicle is a red flag, not a typo to
  // wave through: either the tag was moved, or two tags report the same id.
  const seen = await q1<{ plate: string; unbound_at: string | null }>(
    `select v.plate, t.unbound_at from vehicle_tags t
     join vehicles v on v.id = t.vehicle_id
     where t.tid = $1 order by t.bound_at desc limit 1`,
    [tid]
  );
  if (seen && seen.unbound_at === null) return;

  const epc = str(fd, 'epc') || (await nextEpc());
  const row = await q1<{ id: string }>(
    `insert into vehicle_tags (vehicle_id, tid, epc, created_by)
     values ($1, $2, $3, $4) returning id`,
    [vehicleId, tid, epc, str(fd, 'created_by') || 'admin']
  );
  await audit({
    actor: me.username,
    action: 'bind', entity: 'vehicle_tag', entityId: row?.id,
    after: { vehicleId, tid, epc, rebound: Boolean(seen) },
  });
  revalidatePath('/tags');
  revalidatePath('/vehicles');
  revalidatePath('/');
}

export async function unbindTag(fd: FormData) {
  const me = await requireEditor();
  const id = str(fd, 'id');
  const reason = str(fd, 'reason');
  if (!id) return;
  const before = await q1(`select * from vehicle_tags where id = $1`, [id]);
  await q(
    `update vehicle_tags set unbound_at = now(), unbind_reason = nullif($2,'')
     where id = $1 and unbound_at is null`,
    [id, reason]
  );
  await audit({ actor: me.username, action: 'unbind', entity: 'vehicle_tag', entityId: id, before, after: { reason } });
  revalidatePath('/tags');
  revalidatePath('/vehicles');
  revalidatePath('/');
}

'use server';

import { revalidatePath } from 'next/cache';
import { q, q1 } from '@/lib/db';
import { audit } from '@/lib/audit';
import { requireEditor } from '@/lib/auth';

const str = (fd: FormData, k: string) => String(fd.get(k) ?? '').trim();

export async function createVehicle(fd: FormData) {
  const me = await requireEditor();
  const companyId = str(fd, 'company_id');
  const plate = str(fd, 'plate');
  if (!companyId || !plate) return;

  const row = await q1<{ id: string }>(
    `insert into vehicles (company_id, plate, vehicle_type, note)
     values ($1, $2, nullif($3,''), nullif($4,''))
     on conflict (company_id, plate) do nothing
     returning id`,
    [companyId, plate, str(fd, 'vehicle_type'), str(fd, 'note')]
  );
  if (row) await audit({ actor: me.username, action: 'create', entity: 'vehicle', entityId: row.id, after: { plate, companyId } });
  revalidatePath('/vehicles');
  revalidatePath('/');
}

/**
 * Paste a column of plates straight from the customer's own list.
 * Registering 100 vehicles one form at a time is how F0 slips a week.
 */
export async function bulkAddVehicles(fd: FormData) {
  const me = await requireEditor();
  const companyId = str(fd, 'company_id');
  const type = str(fd, 'vehicle_type');
  const raw = String(fd.get('plates') ?? '');
  if (!companyId || !raw.trim()) return;

  const plates = Array.from(
    new Set(
      raw.split(/[\n,;\t]+/).map((s) => s.trim()).filter((s) => s.length > 0 && s.length <= 40)
    )
  );
  if (plates.length === 0) return;

  const added = await q<{ id: string; plate: string }>(
    `insert into vehicles (company_id, plate, vehicle_type)
     select $1, p, nullif($3,'') from unnest($2::text[]) as p
     on conflict (company_id, plate) do nothing
     returning id, plate`,
    [companyId, plates, type]
  );
  await audit({
    actor: me.username,
    action: 'bulk_create',
    entity: 'vehicle',
    entityId: companyId,
    after: { requested: plates.length, added: added.length, plates: added.map((a) => a.plate) },
  });
  revalidatePath('/vehicles');
  revalidatePath('/');
}

export async function setVehicleStatus(fd: FormData) {
  const me = await requireEditor();
  const id = str(fd, 'id');
  const status = str(fd, 'status');
  if (!id || !['ACTIVE', 'INACTIVE'].includes(status)) return;
  const before = await q1(`select id, plate, status from vehicles where id = $1`, [id]);
  await q(`update vehicles set status = $2::vehicle_status where id = $1`, [id, status]);
  await audit({ actor: me.username, action: 'status', entity: 'vehicle', entityId: id, before, after: { status } });
  revalidatePath('/vehicles');
  revalidatePath('/');
}

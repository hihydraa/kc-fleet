'use server';

import { revalidatePath } from 'next/cache';
import { q, q1 } from '@/lib/db';
import { audit } from '@/lib/audit';
import { requireEditor } from '@/lib/auth';

const str = (fd: FormData, k: string) => String(fd.get(k) ?? '').trim();
const num = (fd: FormData, k: string, dflt = 0) => {
  const v = Number(String(fd.get(k) ?? '').replace(/,/g, ''));
  return Number.isFinite(v) ? v : dflt;
};

export async function createCompany(fd: FormData) {
  const me = await requireEditor();
  const code = str(fd, 'vansale_customer_code');
  const name = str(fd, 'name');
  if (!code || !name) return;

  const row = await q1<{ id: string }>(
    `insert into fleet_companies
       (vansale_customer_code, name, credit_limit, credit_term_days, allocation_mode)
     values ($1, $2, $3, $4, $5)
     on conflict (vansale_customer_code) do nothing
     returning id`,
    [code, name, num(fd, 'credit_limit'), num(fd, 'credit_term_days'), str(fd, 'allocation_mode') || 'CONFIRM']
  );
  if (row) await audit({ actor: me.username, action: 'create', entity: 'fleet_company', entityId: row.id, after: { code, name } });
  revalidatePath('/companies');
  revalidatePath('/');
}

export async function updateCompany(fd: FormData) {
  const me = await requireEditor();
  const id = str(fd, 'id');
  if (!id) return;

  const before = await q1(`select * from fleet_companies where id = $1`, [id]);
  const after = await q1(
    `update fleet_companies set
       name = $2,
       credit_limit = $3,
       credit_term_days = $4,
       allocation_mode = $5,
       warn_threshold_pct = $6,
       active = $7,
       updated_at = now()
     where id = $1
     returning *`,
    [
      id,
      str(fd, 'name'),
      num(fd, 'credit_limit'),
      num(fd, 'credit_term_days'),
      str(fd, 'allocation_mode') || 'CONFIRM',
      num(fd, 'warn_threshold_pct', 10),
      fd.get('active') === 'on',
    ]
  );
  await audit({ actor: me.username, action: 'update', entity: 'fleet_company', entityId: id, before, after });
  revalidatePath('/companies');
  revalidatePath('/');
}

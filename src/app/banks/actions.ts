'use server';

import { revalidatePath } from 'next/cache';
import { q, q1 } from '@/lib/db';
import { audit } from '@/lib/audit';
import { requireEditor } from '@/lib/auth';

const str = (fd: FormData, k: string) => String(fd.get(k) ?? '').trim();

export async function addAccount(_prev: string | null, fd: FormData): Promise<string | null> {
  const me = await requireEditor();
  const bank = str(fd, 'bank_name');
  const name = str(fd, 'account_name');
  const masked = str(fd, 'masked_account');
  if (!bank || !name || !masked) return 'กรอกให้ครบทั้งสามช่อง';

  const digits = masked.replace(/\D/g, '');
  if (digits.length < 4) return 'ต้องมีตัวเลขอย่างน้อย 4 ตัวในเลขบัญชี';

  const row = await q1<{ id: string }>(
    `insert into bank_accounts (bank_name, account_name, masked_account, last4, is_dummy, note)
     values ($1, $2, $3, $4, false, nullif($5,'')) returning id`,
    [bank, name, masked, digits.slice(-4), str(fd, 'note')]
  );
  await audit({ actor: me.username, action: 'create', entity: 'bank_account', entityId: row?.id,
                after: { bank, masked } });
  revalidatePath('/banks');
  return null;
}

export async function setAccountActive(fd: FormData) {
  const me = await requireEditor();
  const id = str(fd, 'id');
  const active = str(fd, 'active') === 'true';
  await q(`update bank_accounts set active = $2 where id = $1`, [id, active]);
  await audit({ actor: me.username, action: 'active', entity: 'bank_account', entityId: id,
                after: { active } });
  revalidatePath('/banks');
}

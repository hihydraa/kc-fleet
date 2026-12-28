'use server';

import { revalidatePath } from 'next/cache';
import { q, q1 } from '@/lib/db';
import { audit } from '@/lib/audit';
import { requireSuperadmin, passwordProblem } from '@/lib/auth';
import { hashPassword } from '@/lib/portal-auth';

const str = (fd: FormData, k: string) => String(fd.get(k) ?? '').trim();
const ROLES = ['OWNER', 'ACCOUNTING', 'TRANSPORT'];

export async function createPortalUser(_prev: string | null, fd: FormData): Promise<string | null> {
  const me = await requireSuperadmin();
  const companyId = str(fd, 'company_id');
  const username = str(fd, 'username').toLowerCase();
  const password = String(fd.get('password') ?? '');
  const role = str(fd, 'role');

  if (!companyId) return 'เลือกบริษัทก่อน';
  if (!/^[a-z0-9._-]{3,32}$/.test(username)) return 'ชื่อผู้ใช้ใช้ได้เฉพาะ a-z 0-9 . _ - ยาว 3-32 ตัว';
  const bad = passwordProblem(password);
  if (bad) return bad;
  if (!ROLES.includes(role)) return 'สิทธิ์ไม่ถูกต้อง';

  let row: { id: string } | null;
  try {
    // Portal and staff usernames live in different tables; a clash is only
    // confusing, not dangerous, but it is still worth refusing.
    if (await q1(`select 1 from portal_users where username = $1`, [username])) {
      return 'มีชื่อผู้ใช้นี้อยู่แล้ว';
    }
    row = await q1<{ id: string }>(
      `insert into portal_users (company_id, username, password_hash, display_name, role, created_by)
       values ($1, $2, $3, nullif($4,''), $5::portal_role, $6) returning id`,
      [companyId, username, await hashPassword(password), str(fd, 'display_name'), role, me.username]
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/relation .* does not exist|type .* does not exist/i.test(msg)) {
      return 'ยังไม่ได้ติดตั้งตารางของ Portal — เปิดหน้า /setup แล้วกดอัปเดตฐานข้อมูลก่อน';
    }
    throw err;
  }
  if (!row) return 'สร้างบัญชีไม่สำเร็จ กรุณาลองใหม่';
  await audit({ actor: me.username, action: 'create', entity: 'portal_user', entityId: row?.id,
                after: { username, role, companyId } });
  revalidatePath('/portal-users');
  return null;
}

export async function setPortalActive(fd: FormData) {
  const me = await requireSuperadmin();
  const id = str(fd, 'id');
  const active = str(fd, 'active') === 'true';
  await q(`update portal_users set active = $2 where id = $1`, [id, active]);
  if (!active) await q(`delete from portal_sessions where user_id = $1`, [id]);
  await audit({ actor: me.username, action: 'active', entity: 'portal_user', entityId: id,
                after: { active } });
  revalidatePath('/portal-users');
}

export async function setPortalPassword(_prev: string | null, fd: FormData): Promise<string | null> {
  const me = await requireSuperadmin();
  const id = str(fd, 'id');
  const password = String(fd.get('password') ?? '');
  const bad = passwordProblem(password);
  if (bad) return bad;
  await q(`update portal_users set password_hash = $2 where id = $1`, [id, await hashPassword(password)]);
  await q(`delete from portal_sessions where user_id = $1`, [id]);
  await audit({ actor: me.username, action: 'password_reset', entity: 'portal_user', entityId: id });
  revalidatePath('/portal-users');
  return null;
}

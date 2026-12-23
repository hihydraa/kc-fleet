'use server';

import { revalidatePath } from 'next/cache';
import { q, q1 } from '@/lib/db';
import { audit } from '@/lib/audit';
import { hashPassword, passwordProblem, requireSuperadmin, type Role } from '@/lib/auth';

const str = (fd: FormData, k: string) => String(fd.get(k) ?? '').trim();
const ROLES: Role[] = ['SUPERADMIN', 'ADMIN', 'VIEWER'];

export async function createUser(_prev: string | null, fd: FormData): Promise<string | null> {
  const me = await requireSuperadmin();
  const username = str(fd, 'username').toLowerCase();
  const password = String(fd.get('password') ?? '');
  const role = str(fd, 'role') as Role;

  if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
    return 'ชื่อผู้ใช้ใช้ได้เฉพาะ a-z 0-9 . _ - ยาว 3-32 ตัว';
  }
  const bad = passwordProblem(password);
  if (bad) return bad;
  if (!ROLES.includes(role)) return 'สิทธิ์ไม่ถูกต้อง';

  const exists = await q1(`select 1 from app_users where username = $1`, [username]);
  if (exists) return 'มีชื่อผู้ใช้นี้อยู่แล้ว';

  const row = await q1<{ id: string }>(
    `insert into app_users (username, password_hash, display_name, role)
     values ($1, $2, nullif($3,''), $4) returning id`,
    [username, await hashPassword(password), str(fd, 'display_name'), role]
  );
  await audit({
    actor: me.username, action: 'create', entity: 'app_user',
    entityId: row?.id, after: { username, role },
  });
  revalidatePath('/users');
  return null;
}

export async function setPassword(_prev: string | null, fd: FormData): Promise<string | null> {
  const me = await requireSuperadmin();
  const id = str(fd, 'id');
  const password = String(fd.get('password') ?? '');
  const bad = passwordProblem(password);
  if (bad) return bad;

  await q(`update app_users set password_hash = $2 where id = $1`, [id, await hashPassword(password)]);
  // Changing a password ends every session that account had open.
  await q(`delete from sessions where user_id = $1`, [id]);
  await audit({ actor: me.username, action: 'password_reset', entity: 'app_user', entityId: id });
  revalidatePath('/users');
  return null;
}

export async function setRole(fd: FormData) {
  const me = await requireSuperadmin();
  const id = str(fd, 'id');
  const role = str(fd, 'role') as Role;
  if (!ROLES.includes(role)) return;

  // Never let the last superadmin demote themselves out of the system.
  if (id === me.id && role !== 'SUPERADMIN') {
    const others = await q1<{ n: string }>(
      `select count(*) as n from app_users where role = 'SUPERADMIN' and active and id <> $1`,
      [id]
    );
    if (Number(others?.n ?? 0) === 0) return;
  }
  await q(`update app_users set role = $2::user_role where id = $1`, [id, role]);
  await audit({ actor: me.username, action: 'role', entity: 'app_user', entityId: id, after: { role } });
  revalidatePath('/users');
}

export async function setActive(fd: FormData) {
  const me = await requireSuperadmin();
  const id = str(fd, 'id');
  const active = str(fd, 'active') === 'true';

  if (id === me.id && !active) return; // no locking yourself out
  await q(`update app_users set active = $2 where id = $1`, [id, active]);
  if (!active) await q(`delete from sessions where user_id = $1`, [id]);
  await audit({ actor: me.username, action: 'active', entity: 'app_user', entityId: id, after: { active } });
  revalidatePath('/users');
}

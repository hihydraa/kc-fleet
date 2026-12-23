import 'server-only';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { q, q1 } from './db';

const scrypt = promisify(scryptCb) as (
  password: string,
  salt: Buffer,
  keylen: number
) => Promise<Buffer>;

export const COOKIE = 'kcf_session';
const SESSION_DAYS = 7;

export type { Role } from './roles';
import type { Role } from './roles';
export { ROLE_LABEL } from './roles';
export type User = {
  id: string;
  username: string;
  display_name: string | null;
  role: Role;
};

/* ------------------------------------------------------------- passwords */

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, 64);
  return `scrypt$${salt.toString('hex')}$${key.toString('hex')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [alg, saltHex, keyHex] = stored.split('$');
  if (alg !== 'scrypt' || !saltHex || !keyHex) return false;
  const expected = Buffer.from(keyHex, 'hex');
  const actual = await scrypt(password, Buffer.from(saltHex, 'hex'), expected.length);
  // Constant-time: a wrong password must not be rejected faster than a right one.
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/** Minimum the system will accept. Short passwords are the usual way in. */
export function passwordProblem(password: string): string | null {
  if (password.length < 8) return 'รหัสผ่านต้องยาวอย่างน้อย 8 ตัวอักษร';
  return null;
}

/* -------------------------------------------------------------- sessions */

export async function createSession(userId: string, userAgent?: string): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  await q(
    `insert into sessions (token, user_id, expires_at, user_agent)
     values ($1, $2, now() + ($3 || ' days')::interval, $4)`,
    [token, userId, String(SESSION_DAYS), userAgent?.slice(0, 300) ?? null]
  );
  const jar = await cookies();
  jar.set(COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  });
  return token;
}

export async function destroySession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await q(`delete from sessions where token = $1`, [token]);
  jar.delete(COOKIE);
}

/** The signed-in user, or null. Never throws, so a layout can call it. */
export async function currentUser(): Promise<User | null> {
  let token: string | undefined;
  try {
    token = (await cookies()).get(COOKIE)?.value;
  } catch {
    return null;
  }
  if (!token) return null;
  try {
    return await q1<User>(
      `select u.id, u.username, u.display_name, u.role
       from sessions s
       join app_users u on u.id = s.user_id
       where s.token = $1 and s.expires_at > now() and u.active`,
      [token]
    );
  } catch {
    // Database not reachable or not migrated yet: treat as signed out rather
    // than crashing every page with a stack trace.
    return null;
  }
}

/** Use at the top of every protected page. */
export async function requireUser(): Promise<User> {
  const user = await currentUser();
  if (!user) redirect('/login');
  return user;
}

export function canEdit(user: User): boolean {
  return user.role === 'SUPERADMIN' || user.role === 'ADMIN';
}

/** Use at the top of every server action that changes data. */
export async function requireEditor(): Promise<User> {
  const user = await requireUser();
  if (!canEdit(user)) throw new Error('บัญชีนี้มีสิทธิ์ดูอย่างเดียว');
  return user;
}

export async function requireSuperadmin(): Promise<User> {
  const user = await requireUser();
  // Send them somewhere they can use rather than showing an error page.
  if (user.role !== 'SUPERADMIN') redirect('/');
  return user;
}

/* ----------------------------------------------------------------- login */

export async function attemptLogin(
  username: string,
  password: string,
  userAgent?: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const name = username.trim().toLowerCase();

  // Slow down guessing against one account without locking a real user out.
  const recent = await q1<{ n: string }>(
    `select count(*) as n from login_attempts
     where username = $1 and ok = false and at > now() - interval '10 minutes'`,
    [name]
  );
  if (Number(recent?.n ?? 0) >= 8) {
    return { ok: false, error: 'ลองผิดหลายครั้งเกินไป กรุณารอสัก 10 นาที' };
  }

  const row = await q1<{ id: string; password_hash: string; active: boolean }>(
    `select id, password_hash, active from app_users where username = $1`,
    [name]
  );
  const good = row?.active ? await verifyPassword(password, row.password_hash) : false;

  await q(`insert into login_attempts (username, ok) values ($1, $2)`, [name, good]);

  if (!good) {
    // Same message whether the user exists or not: do not confirm usernames.
    return { ok: false, error: 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง' };
  }

  await q(`update app_users set last_login_at = now() where id = $1`, [row!.id]);
  await createSession(row!.id, userAgent);
  return { ok: true };
}

/** True once at least one account exists — used to lock the bootstrap route. */
export async function hasAnyUser(): Promise<boolean> {
  try {
    const row = await q1<{ n: string }>(`select count(*) as n from app_users`);
    return Number(row?.n ?? 0) > 0;
  } catch {
    return false;
  }
}

import 'server-only';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { randomBytes } from 'node:crypto';
import { q, q1 } from './db';
import { hashPassword, verifyPassword } from './auth';

export const PORTAL_COOKIE = 'kcf_portal';
const SESSION_DAYS = 14;

export type PortalRole = 'OWNER' | 'ACCOUNTING' | 'TRANSPORT';
export type PortalUser = {
  id: string;
  company_id: string;
  username: string;
  display_name: string | null;
  role: PortalRole;
  company_name: string;
  vansale_customer_code: string;
};

export const PORTAL_ROLE_LABEL: Record<PortalRole, string> = {
  OWNER: 'เจ้าของ',
  ACCOUNTING: 'บัญชี',
  TRANSPORT: 'หัวหน้าขนส่ง',
};

/** May the account start a payment, or only look? */
export const canPay = (u: PortalUser) => u.role === 'OWNER' || u.role === 'ACCOUNTING';

export async function currentPortalUser(): Promise<PortalUser | null> {
  let token: string | undefined;
  try {
    token = (await cookies()).get(PORTAL_COOKIE)?.value;
  } catch {
    return null;
  }
  if (!token) return null;
  try {
    return await q1<PortalUser>(
      `select u.id, u.company_id, u.username, u.display_name, u.role,
              c.name as company_name, c.vansale_customer_code
       from portal_sessions s
       join portal_users u    on u.id = s.user_id
       join fleet_companies c on c.id = u.company_id
       where s.token = $1 and s.expires_at > now() and u.active and c.active`,
      [token]
    );
  } catch {
    return null;
  }
}

/**
 * Every portal page starts here, and every portal query filters by the
 * company_id this returns. A customer must never be able to reach another
 * customer's data by changing a number in a URL, so no portal query ever takes
 * a company from the request.
 */
export async function requirePortalUser(): Promise<PortalUser> {
  const u = await currentPortalUser();
  if (!u) redirect('/portal/login');
  return u;
}

export async function portalLogin(
  username: string,
  password: string,
  userAgent?: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const name = username.trim().toLowerCase();

  let row: { fails: string; id: string | null; password_hash: string | null; active: boolean | null } | null;
  try {
    row = await q1(
      `select
         (select count(*) from login_attempts la
          where la.username = $1 and la.scope = 'portal' and la.ok = false
            and la.at > now() - interval '10 minutes') as fails,
         u.id, u.password_hash, u.active
       from (select 1) as anchor
       left join portal_users u on u.username = $1`,
      [name]
    );
  } catch (err) {
    // A missing table reads to the user as "my password stopped working".
    // Say what is actually wrong instead.
    const msg = err instanceof Error ? err.message : String(err);
    if (/relation .* does not exist|column .* does not exist/i.test(msg)) {
      return {
        ok: false,
        error: 'ระบบยังไม่ได้ติดตั้งส่วนของลูกค้า — ให้ผู้ดูแลเปิดหน้า /setup แล้วกดอัปเดตฐานข้อมูลก่อน',
      };
    }
    throw err;
  }
  if (Number(row?.fails ?? 0) >= 8) {
    return { ok: false, error: 'ลองผิดหลายครั้งเกินไป กรุณารอสัก 10 นาที' };
  }

  const stored =
    row?.active && row.password_hash
      ? row.password_hash
      : 'scrypt$00000000000000000000000000000000$' + '0'.repeat(128);
  const good = (await verifyPassword(password, stored)) && Boolean(row?.id) && Boolean(row?.active);

  if (!good) {
    await q(`insert into login_attempts (username, ok, scope) values ($1, false, 'portal')`, [name]);
    return { ok: false, error: 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง' };
  }

  const token = randomBytes(32).toString('base64url');
  await q(
    `with attempt as (
       insert into login_attempts (username, ok, scope) values ($1, true, 'portal')
     ), stamp as (
       update portal_users set last_login_at = now() where id = $2
     )
     insert into portal_sessions (token, user_id, expires_at, user_agent)
     values ($3, $2, now() + interval '14 days', $4)`,
    [name, row!.id, token, userAgent?.slice(0, 300) ?? null]
  );
  const jar = await cookies();
  jar.set(PORTAL_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  });
  return { ok: true };
}

export async function portalLogout() {
  const jar = await cookies();
  const token = jar.get(PORTAL_COOKIE)?.value;
  if (token) await q(`delete from portal_sessions where token = $1`, [token]);
  jar.delete(PORTAL_COOKIE);
}

export { hashPassword };

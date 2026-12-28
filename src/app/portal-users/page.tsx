import Nav from '@/components/Nav';
import { q } from '@/lib/db';
import { requireSuperadmin } from '@/lib/auth';
import Forms from './forms';

export const dynamic = 'force-dynamic';

export default async function PortalUsers() {
  const me = await requireSuperadmin();
  type PU = {
    id: string; username: string; display_name: string | null; role: string;
    active: boolean; company_name: string; last_login_at: string | null;
  };
  const companies = await q<{ id: string; name: string; vansale_customer_code: string }>(
    `select id, name, vansale_customer_code from fleet_companies where active order by name`
  );
  // Missing tables must read as "not installed yet", not as a crashed page.
  let users: PU[] = [];
  let notInstalled = false;
  try {
    users = await q<PU>(
      `select u.id, u.username, u.display_name, u.role, u.active,
              c.name as company_name, u.last_login_at
       from portal_users u
       join fleet_companies c on c.id = u.company_id
       order by u.active desc, c.name, u.username`
    );
  } catch {
    notInstalled = true;
  }

  return (
    <div className="shell">
      <Nav active="/portal-users" user={me} />
      <main>
        <h1>บัญชีลูกค้า (Portal)</h1>
        <p className="lede">
          บัญชีสำหรับให้ลูกค้าเข้าดูบิลและแจ้งชำระเองที่ <code>/portal</code>
          แต่ละบัญชีผูกกับบริษัทเดียวเสมอ และเห็นได้เฉพาะข้อมูลของบริษัทนั้น
        </p>
        <div className="warnbox">
          บัญชีลูกค้าแยกจากบัญชีพนักงานคนละชุด คนละตาราง คนละคุกกี้ —
          บัญชีลูกค้าเข้าหน้าจัดการของ KCP ไม่ได้ และบัญชีพนักงานก็ไม่ได้เข้า Portal ด้วยบัญชีเดียวกัน
        </div>
        {notInstalled ? (
          <div className="warnbox">
            <b>ยังไม่ได้ติดตั้งตารางของ Portal</b> — เปิดหน้า <a href="/setup">/setup</a>{' '}
            ใส่ FLEET_API_KEY แล้วกด <b>อัปเดตฐานข้อมูล</b> จากนั้นกลับมาหน้านี้อีกครั้ง
          </div>
        ) : (
          <Forms companies={companies} users={users} />
        )}
      </main>
    </div>
  );
}

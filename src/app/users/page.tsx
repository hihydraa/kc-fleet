import Nav from '@/components/Nav';
import SchemaBanner from '@/components/SchemaBanner';
import { q } from '@/lib/db';
import { requireSuperadmin, ROLE_LABEL, type Role } from '@/lib/auth';
import UserForms from './forms';

export const dynamic = 'force-dynamic';

type U = {
  id: string; username: string; display_name: string | null; role: Role;
  active: boolean; created_at: string; last_login_at: string | null;
};

export default async function Users() {
  const me = await requireSuperadmin();
  const rows = await q<U>(
    `select id, username, display_name, role, active, created_at, last_login_at
     from app_users order by active desc, username`
  );
  return (
    <div className="shell">
      <Nav active="/users" user={me} />
      <main>
        <SchemaBanner />
        <h1>ผู้ใช้งาน</h1>
        <p className="lede">
          สิทธิ์มีสามระดับ — <b>ผู้ดูแลสูงสุด</b> จัดการผู้ใช้ได้ด้วย
          <b> แก้ไขข้อมูลได้</b> ใช้งานทุกหน้าแต่จัดการผู้ใช้ไม่ได้
          <b> ดูอย่างเดียว</b> เปิดดูได้แต่กดแก้อะไรไม่ได้ เหมาะกับบัญชีหรือหัวหน้าขนส่ง
        </p>
        <UserForms users={rows} meId={me.id} />
      </main>
    </div>
  );
}

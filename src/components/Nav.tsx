import Link from 'next/link';
import { logout } from '@/app/login/actions';
import { ROLE_LABEL, type Role } from '@/lib/roles';

const ITEMS = [
  { href: '/', label: 'ภาพรวม' },
  { href: '/forecourt', label: 'จอหน้าลาน' },
  { href: '/companies', label: 'บริษัทลูกค้า' },
  { href: '/vehicles', label: 'ทะเบียนรถ' },
  { href: '/invoices', label: 'บิลจาก Vansale' },
  { href: '/tags', label: 'ออกแท็ก RFID' },
  { href: '/credit', label: 'ซิงก์วงเงิน Vansale' },
  { href: '/slips', label: 'ตรวจสลิป' },
  { href: '/allocations', label: 'ตัดรับชำระ' },
  { href: '/banks', label: 'บัญชีรับเงิน' },
];

export default function Nav({
  active,
  user,
}: {
  active: string;
  user: { username: string; display_name: string | null; role: Role };
}) {
  return (
    <nav className="side">
      <Link href="/" className="brand" aria-label="KC Petrol หน้าหลัก">
        <img src="/kc-petrol.svg" width="86" height="44" alt="KC Petrol" />
      </Link>
      <div className="routes">
        {ITEMS.slice(0, 4).map(i => (
          <Link key={i.href} href={i.href} aria-current={i.href === active ? 'page' : undefined}>{i.label}</Link>
        ))}
        <details>
          <summary className={ITEMS.slice(4).some(i => i.href === active) || active === '/users' ? 'on' : ''}>เมนูเพิ่มเติม</summary>
          <div className="dropdown">
            {ITEMS.slice(4).map(i => (
              <Link key={i.href} href={i.href} aria-current={i.href === active ? 'page' : undefined}>{i.label}</Link>
            ))}
            {user.role === 'SUPERADMIN' && <Link href="/users">ผู้ใช้งาน</Link>}
          </div>
        </details>
      </div>
      <details className="who">
        <summary aria-label="บัญชีผู้ใช้">{(user.display_name || user.username).slice(0, 2).toUpperCase()}</summary>
        <div className="dropdown">
          <b>{user.display_name || user.username}</b>
          <span>{ROLE_LABEL[user.role]}</span>
          <form action={logout}><button type="submit" className="link">ออกจากระบบ</button></form>
        </div>
      </details>
    </nav>
  );
}

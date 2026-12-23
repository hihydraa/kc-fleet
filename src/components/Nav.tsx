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
      <div className="brand">
        KC Fleet
        <small>ฐานข้อมูลหลัก · F0</small>
      </div>
      {ITEMS.map((i) => (
        <Link key={i.href} href={i.href} className={i.href === active ? 'on' : ''}>
          {i.label}
        </Link>
      ))}
      {user.role === 'SUPERADMIN' && (
        <Link href="/users" className={active === '/users' ? 'on' : ''}>ผู้ใช้งาน</Link>
      )}
      <div className="who">
        <b>{user.display_name || user.username}</b>
        <span>{ROLE_LABEL[user.role]}</span>
        <form action={logout}><button type="submit" className="link">ออกจากระบบ</button></form>
      </div>
    </nav>
  );
}

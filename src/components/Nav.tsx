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
  { href: '/portal-users', label: 'บัญชีลูกค้า' },
];

export default function Nav({
  active,
  user,
}: {
  active: string;
  user: { username: string; display_name: string | null; role: Role };
}) {
  const icons = [
    'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
    'M3 21h12M5 21V3h9v18M5 10h9M14 12h2q2 0 2 2v3a2 2 0 0 0 4 0V8l-4-4',
    'M3 21h18M5 21V3h10v18M15 9h5v12M8 7h4M8 11h4M8 15h4',
    'M5 18H2V5h12v13H9M14 9h5l3 5v4h-2M14 18h2M9 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0M20 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
    'M5 21V3h14v18l-4-2-3 2-3-2zM9 8h6M9 12h6',
    'M3 3h9l10 10-9 9L3 12zM8 8h.1',
    'M3 9a9 9 0 0 1 16-3l2 3m0-5v5h-5M21 15a9 9 0 0 1-16 3l-2-3m0 5v-5h5',
    'M5 3h14v18H5zM8 12l3 3 5-6',
    'M2 5h20v14H2zM2 10h20M6 15h4',
    'M2 9l10-6 10 6zM5 12v6M12 12v6M19 12v6M2 21h20',
    'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8',
  ];
  return (
    <nav className="side" aria-label="เมนูหลัก">
      <Link href="/" className="brand">
        <img src="/kc-petrol.svg" width="76" height="40" alt="KC Petrol" />
        <span>KC Fleet<small>สาขาสีดา</small></span>
      </Link>
      <input className="toggle" id="menu" type="checkbox" aria-label="แสดงเมนู" aria-controls="routes" />
      <label htmlFor="menu">☰　เมนู</label>
      <div id="routes">
        {[[0,1],[2,3,5],[6,4,7,8,9]].map((group,n) => (
          <section key={n}>
            <small>{['งานหน้าลาน','ข้อมูลหลัก','เครดิตและบัญชี'][n]}</small>
            {group.map(index => {
              const item = ITEMS[index];
              return <Link key={item.href} href={item.href} aria-current={active === item.href ? 'page' : undefined}>
                <svg width="19" height="19" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.7" fill="none" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true"><path d={icons[index]} /></svg>
                {item.label}
              </Link>;
            })}
          </section>
        ))}
        {user.role === 'SUPERADMIN' && <Link href="/users" aria-current={active === '/users' ? 'page' : undefined}>จัดการผู้ใช้งาน</Link>}
        <a href="/simulation.html" target="_blank" rel="noopener noreferrer">ฝึกใช้งาน (ข้อมูลจำลอง) ↗</a>
        <div className="who">
          <b>{user.display_name || user.username}</b>
          <small>{ROLE_LABEL[user.role]}</small>
          <form action={logout}><button type="submit" className="link">ออกจากระบบ</button></form>
        </div>
      </div>
    </nav>
  );
}

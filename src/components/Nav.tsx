import Link from 'next/link';
import { logout } from '@/app/login/actions';
import { ROLE_LABEL, type Role } from '@/lib/roles';

type Item = { href: string; label: string; icon: string };

/**
 * Menus are grouped by href, not by position.
 *
 * The earlier version listed groups as index numbers into a separate array, so
 * adding a menu item without also editing the index lists made it vanish with
 * no error anywhere. UNGROUPED below closes that hole: anything not placed in
 * a group still renders, at the end, instead of disappearing.
 */
const ITEMS: Item[] = [
  { href: '/', label: 'ภาพรวม',
    icon: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z' },
  { href: '/forecourt', label: 'จอหน้าลาน',
    icon: 'M3 21h12M5 21V3h9v18M5 10h9M14 12h2q2 0 2 2v3a2 2 0 0 0 4 0V8l-4-4' },
  { href: '/companies', label: 'บริษัทลูกค้า',
    icon: 'M3 21h18M5 21V3h10v18M15 9h5v12M8 7h4M8 11h4M8 15h4' },
  { href: '/vehicles', label: 'ทะเบียนรถ',
    icon: 'M5 18H2V5h12v13H9M14 9h5l3 5v4h-2M14 18h2M9 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0M20 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0' },
  { href: '/tags', label: 'ออกแท็ก RFID',
    icon: 'M3 3h9l10 10-9 9L3 12zM8 8h.1' },
  { href: '/invoices', label: 'บิลจาก Vansale',
    icon: 'M5 21V3h14v18l-4-2-3 2-3-2zM9 8h6M9 12h6' },
  { href: '/credit', label: 'ซิงก์วงเงิน Vansale',
    icon: 'M3 9a9 9 0 0 1 16-3l2 3m0-5v5h-5M21 15a9 9 0 0 1-16 3l-2-3m0 5v-5h5' },
  { href: '/slips', label: 'ตรวจสลิป',
    icon: 'M5 3h14v18H5zM8 12l3 3 5-6' },
  { href: '/allocations', label: 'ตัดรับชำระ',
    icon: 'M2 5h20v14H2zM2 10h20M6 15h4' },
  { href: '/worker', label: 'บอท Vansale',
    icon: 'M9 3h6v3H9zM4 6h16v12H4zM8 10h.01M12 10h.01M16 10h.01M8 14h8' },
  { href: '/vansale', label: 'นำเข้ารับชำระ Vansale',
    icon: 'M12 3v10M8 9l4 4 4-4M4 17h16v4H4z' },
  { href: '/express', label: 'ตัดชำระใน Express',
    icon: 'M4 4h16v16H4zM8 9h8M8 13h8M8 17h4' },
  { href: '/banks', label: 'บัญชีรับเงิน',
    icon: 'M2 9l10-6 10 6zM5 12v6M12 12v6M19 12v6M2 21h20' },
];

const GROUPS: { title: string; hrefs: string[] }[] = [
  { title: 'งานหน้าลาน',     hrefs: ['/', '/forecourt'] },
  { title: 'ข้อมูลหลัก',      hrefs: ['/companies', '/vehicles', '/tags'] },
  { title: 'เครดิตและบัญชี', hrefs: ['/credit', '/invoices', '/slips', '/allocations', '/vansale', '/banks'] },
];

const GROUPED = new Set(GROUPS.flatMap((g) => g.hrefs));
const UNGROUPED = ITEMS.filter((i) => !GROUPED.has(i.href));

// Account management, both kinds, in one place and for superadmins only -
// which is also what both pages enforce on the server.
const ADMIN_ITEMS: Item[] = [
  { href: '/users', label: 'ผู้ใช้งาน (พนักงาน)',
    icon: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8' },
  { href: '/portal-users', label: 'บัญชีลูกค้า (Portal)',
    icon: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8' },
];

function Row({ item, active }: { item: Item; active: string }) {
  return (
    <Link href={item.href} aria-current={active === item.href ? 'page' : undefined}>
      <svg width="19" height="19" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.7"
           fill="none" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
        <path d={item.icon} />
      </svg>
      {item.label}
    </Link>
  );
}

export default function Nav({
  active,
  user,
}: {
  active: string;
  user: { username: string; display_name: string | null; role: Role };
}) {
  const byHref = new Map(ITEMS.map((i) => [i.href, i]));
  return (
    <nav className="side" aria-label="เมนูหลัก">
      <Link href="/" className="brand">
        <img src="/kc-petrol.svg" width="76" height="40" alt="KC Petrol" />
        <span>KC Fleet<small>สาขาสีดา</small></span>
      </Link>
      <input className="toggle" id="menu" type="checkbox" aria-label="แสดงเมนู" aria-controls="routes" />
      <label htmlFor="menu">☰　เมนู</label>
      <div id="routes">
        {GROUPS.map((g) => (
          <section key={g.title}>
            <small>{g.title}</small>
            {g.hrefs.map((h) => {
              const item = byHref.get(h);
              return item ? <Row key={h} item={item} active={active} /> : null;
            })}
          </section>
        ))}
        {UNGROUPED.length > 0 && (
          <section>
            <small>อื่น ๆ</small>
            {UNGROUPED.map((i) => <Row key={i.href} item={i} active={active} />)}
          </section>
        )}
        {user.role === 'SUPERADMIN' && (
          <section>
            <small>จัดการบัญชี</small>
            {ADMIN_ITEMS.map((i) => <Row key={i.href} item={i} active={active} />)}
          </section>
        )}
        <a href="/simulation.html" target="_blank" rel="noopener noreferrer">
          ฝึกใช้งาน (ข้อมูลจำลอง) ↗
        </a>
        <div className="who">
          <b>{user.display_name || user.username}</b>
          <small>{ROLE_LABEL[user.role]}</small>
          <form action={logout}><button type="submit" className="link">ออกจากระบบ</button></form>
        </div>
      </div>
    </nav>
  );
}

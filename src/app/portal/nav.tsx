import Link from 'next/link';
import { logout } from './actions';
import { PORTAL_ROLE_LABEL, type PortalUser } from '@/lib/portal-auth';

const ITEMS: { href: string; label: string; short: string; icon: string }[] = [
  { href: '/portal', label: 'ภาพรวม', short: 'ภาพรวม',
    icon: 'M3 12l9-8 9 8M5 10v10h14V10' },
  { href: '/portal/invoices', label: 'บิลและชำระเงิน', short: 'ชำระเงิน',
    icon: 'M5 3h14v18l-4-2-3 2-3-2-4 2zM9 8h6M9 12h6' },
  { href: '/portal/vehicles', label: 'รถของเรา', short: 'รถ',
    icon: 'M5 18H2V5h12v13H9M14 9h5l3 5v4h-2M14 18h2M9 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0M20 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0' },
  { href: '/portal/payments', label: 'ประวัติการชำระ', short: 'ประวัติ',
    icon: 'M12 8v5l3 2M3 12a9 9 0 1 0 2-5.7M3 4v4h4' },
];

export default function PortalNav({ active, user }: { active: string; user: PortalUser }) {
  return (
    <>
      <header className="pbar">
        <div className="pbar-in">
          <img className="logo" src="/kc-petrol.svg" alt="" aria-hidden="true" />
          <div className="pbrand">KC Fleet<small>สำหรับลูกค้า</small></div>
          <nav aria-label="เมนู">
            {ITEMS.map((i) => (
              <Link key={i.href} href={i.href} className={i.href === active ? 'on' : ''}>
                {i.label}
              </Link>
            ))}
          </nav>
          <div className="pwho">
            <b>{user.company_name}</b>
            <span>{user.display_name || user.username} · {PORTAL_ROLE_LABEL[user.role]}</span>
            <form action={logout}><button type="submit">ออกจากระบบ</button></form>
          </div>
        </div>
      </header>

      {/* Phones get thumb-reachable tabs instead of a menu they have to hunt for. */}
      <nav className="ptabs" aria-label="เมนูล่าง">
        {ITEMS.map((i) => (
          <Link key={i.href} href={i.href} className={i.href === active ? 'on' : ''}
                aria-current={i.href === active ? 'page' : undefined}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
                 strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d={i.icon} />
            </svg>
            {i.short}
          </Link>
        ))}
      </nav>
    </>
  );
}

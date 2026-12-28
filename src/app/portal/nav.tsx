import Link from 'next/link';
import { logout } from './actions';
import { PORTAL_ROLE_LABEL, type PortalUser } from '@/lib/portal-auth';

const ITEMS = [
  { href: '/portal', label: 'ภาพรวม' },
  { href: '/portal/invoices', label: 'บิลและชำระเงิน' },
  { href: '/portal/vehicles', label: 'รถของเรา' },
  { href: '/portal/payments', label: 'ประวัติการชำระ' },
];

export default function PortalNav({ active, user }: { active: string; user: PortalUser }) {
  return (
    <header className="pbar">
      <div className="pbar-in">
        <div className="pbrand">
          KC Fleet<small>สำหรับลูกค้า</small>
        </div>
        <nav>
          {ITEMS.map((i) => (
            <Link key={i.href} href={i.href} className={i.href === active ? 'on' : ''}>
              {i.label}
            </Link>
          ))}
        </nav>
        <div className="pwho">
          <b>{user.company_name}</b>
          <span>{user.display_name || user.username} · {PORTAL_ROLE_LABEL[user.role]}</span>
          <form action={logout}><button type="submit" className="link">ออกจากระบบ</button></form>
        </div>
      </div>
    </header>
  );
}

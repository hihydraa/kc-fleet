import Link from 'next/link';

const ITEMS = [
  { href: '/', label: 'ภาพรวม' },
  { href: '/companies', label: 'บริษัทลูกค้า' },
  { href: '/vehicles', label: 'ทะเบียนรถ' },
  { href: '/tags', label: 'ออกแท็ก RFID' },
  { href: '/credit', label: 'ซิงก์วงเงิน Vansale' },
];

export default function Nav({ active }: { active: string }) {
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
    </nav>
  );
}

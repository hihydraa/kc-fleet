import Nav from '@/components/Nav';
import { requireUser } from '@/lib/auth';
import { q } from '@/lib/db';
import { money, freshness, STATUS_LABEL, ALLOC_LABEL, type CreditStatus } from '@/lib/credit';

export const dynamic = 'force-dynamic';

type Row = {
  company_id: string;
  vansale_customer_code: string;
  name: string;
  allocation_mode: string;
  credit_limit: string;
  available: string;
  overdue_amount: string;
  overdue_days: number;
  credit_status: CreditStatus;
  captured_at: string | null;
};

export default async function Home() {
  const me = await requireUser();
  const [[stats], rows] = await Promise.all([
    q<{ companies: string; vehicles: string; tagged: string; untagged: string }>(`
    select
      (select count(*) from fleet_companies where active)                        as companies,
      (select count(*) from vehicles where status = 'ACTIVE')                    as vehicles,
      (select count(*) from vehicle_tags where unbound_at is null)               as tagged,
      (select count(*) from vehicles v where v.status = 'ACTIVE'
         and not exists (select 1 from vehicle_tags t
                         where t.vehicle_id = v.id and t.unbound_at is null))    as untagged
  `),
    q<Row>(`select * from company_credit where active order by credit_status, name`),
  ]);

  return (
    <div className="shell">
      <Nav active="/" user={me} />
      <main>
        <h1>ภาพรวมฐานข้อมูลหลัก</h1>
        <p><a href="/simulation">เปิดโหมดฝึกสาขาสีดา · ข้อมูลจำลอง</a></p>
        <p className="lede">
          ทุกอย่างในหน้านี้คือข้อมูลที่จอหน้าลานต้องใช้ตอนรถมาเติม ถ้ารถคันไหนยังไม่มีแท็ก
          จอจะไม่มีอะไรให้แสดง ตัวเลขวงเงินทั้งหมดเป็นสำเนาจาก Vansale พร้อมเวลาที่ดึงมา
        </p>

        <div className="grid">
          <div className="stat"><b>{stats.companies}</b><span>บริษัทลูกค้าที่ใช้งาน</span></div>
          <div className="stat"><b>{stats.vehicles}</b><span>รถที่ใช้งาน</span></div>
          <div className="stat"><b>{stats.tagged}</b><span>ผูกแท็กแล้ว</span></div>
          <div className={Number(stats.untagged) > 0 ? 'stat alert' : 'stat'}>
            <b>{stats.untagged}</b><span>ยังไม่ผูกแท็ก</span>
          </div>
        </div>

        {Number(stats.untagged) > 0 && (
          <div className="warnbox">
            ยังมีรถ {stats.untagged} คันที่ไม่มีแท็ก — รถเหล่านี้จะไม่ถูกระบบรู้จักที่หน้าลาน
            ต้องผูกแท็กให้ครบก่อนเริ่ม shadow mode (ดูหน้า <b>ออกแท็ก RFID</b>)
          </div>
        )}

        <h2>สถานะเครดิตรายบริษัท</h2>
        <div className="card" style={{ padding: 0 }}>
          <table>
            <thead>
              <tr>
                <th>บริษัท</th>
                <th>รหัส Vansale</th>
                <th className="num">วงเงิน</th>
                <th className="num">ใช้ได้จริง</th>
                <th className="num">เกินกำหนด</th>
                <th>สถานะ</th>
                <th>โหมดตัดรับชำระ</th>
                <th>ดึงข้อมูลเมื่อ</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const f = freshness(r.captured_at);
                return (
                  <tr key={r.company_id}>
                    <td>{r.name}</td>
                    <td><span className="tag">{r.vansale_customer_code}</span></td>
                    <td className="num">{money(r.credit_limit)}</td>
                    <td className="num">{money(r.available)}</td>
                    <td className="num">
                      {Number(r.overdue_amount) > 0
                        ? money(r.overdue_amount) + ' (' + r.overdue_days + ' วัน)'
                        : '—'}
                    </td>
                    <td>
                      <span className={'pill ' + r.credit_status}>
                        <i />{STATUS_LABEL[r.credit_status]}
                      </span>
                    </td>
                    <td>{ALLOC_LABEL[r.allocation_mode] ?? r.allocation_mode}</td>
                    <td className={f.stale ? 'stale' : undefined}>{f.text}</td>
                  </tr>
                );
              })}
              {rows.length === 0 && (
                <tr><td colSpan={8} className="empty">ยังไม่มีบริษัทลูกค้า</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="note">
          <b>ใช้ได้จริง</b> = วงเงินคงเหลือใน Vansale บวกวงเงินชั่วคราวจากสลิปที่รับแล้วแต่ยังไม่ได้คีย์เข้า Vansale
          ตัวเลขนี้คือตัวที่จอหน้าลานใช้ตัดสินใจ ไม่ใช่วงเงินคงเหลือดิบ
        </p>
      </main>
    </div>
  );
}

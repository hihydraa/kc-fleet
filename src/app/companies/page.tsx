import Nav from '@/components/Nav';
import SchemaBanner from '@/components/SchemaBanner';
import { requireUser, canEdit } from '@/lib/auth';
import { q } from '@/lib/db';
import { money, ALLOC_LABEL } from '@/lib/credit';
import { createCompany, updateCompany } from './actions';

export const dynamic = 'force-dynamic';

type Co = {
  id: string; vansale_customer_code: string; name: string; allocation_mode: string;
  credit_limit: string; credit_term_days: number; warn_threshold_pct: number;
  active: boolean; vehicle_count: string;
};

const MODES = ['AUTO', 'CONFIRM', 'MANUAL'];

export default async function Companies({
  searchParams,
}: { searchParams: Promise<{ edit?: string }> }) {
  const me = await requireUser();
  const editable = canEdit(me);
  const { edit } = await searchParams;
  const rows = await q<Co>(`
    select c.*, (select count(*) from vehicles v where v.company_id = c.id) as vehicle_count
    from fleet_companies c order by c.active desc, c.name
  `);
  const editing = rows.find((r) => r.id === edit);

  return (
    <div className="shell">
      <Nav active="/companies" user={me} />
      <main>
        <SchemaBanner />
        <h1>บริษัทลูกค้า</h1>
        <p className="lede">
          <b>รหัส Vansale</b> คือสิ่งเดียวที่เชื่อมฐานข้อมูลนี้เข้ากับยอดหนี้จริง
          ถ้ากรอกผิด วงเงินจะไปผูกกับลูกค้าผิดราย ตรวจให้ตรงกับที่อยู่ในระบบ Vansale ก่อนบันทึก
        </p>

        {editable && (editing ? (
          <div className="card">
            <h2 style={{ marginTop: 0 }}>แก้ไข {editing.name}</h2>
            <form action={updateCompany} className="row">
              <input type="hidden" name="id" value={editing.id} />
              <div className="fld">
                <label>ชื่อบริษัท</label>
                <input name="name" defaultValue={editing.name} required />
              </div>
              <div className="fld sm">
                <label>วงเงิน (บาท)</label>
                <input name="credit_limit" defaultValue={editing.credit_limit} />
              </div>
              <div className="fld sm">
                <label>เครดิตเทอม (วัน)</label>
                <input name="credit_term_days" defaultValue={editing.credit_term_days} />
              </div>
              <div className="fld sm">
                <label>เตือนที่ (% ของวงเงิน)</label>
                <input name="warn_threshold_pct" defaultValue={editing.warn_threshold_pct} />
              </div>
              <div className="fld">
                <label>โหมดตัดรับชำระ</label>
                <select name="allocation_mode" defaultValue={editing.allocation_mode}>
                  {MODES.map((m) => <option key={m} value={m}>{ALLOC_LABEL[m]}</option>)}
                </select>
              </div>
              <div className="fld sm">
                <label>ใช้งาน</label>
                <input type="checkbox" name="active" defaultChecked={editing.active}
                       style={{ width: 'auto', marginTop: 8 }} />
              </div>
              <button type="submit">บันทึก</button>
              <a href="/companies"><button type="button" className="ghost">ยกเลิก</button></a>
            </form>
          </div>
        ) : (
          <div className="card">
            <h2 style={{ marginTop: 0 }}>เพิ่มบริษัทใหม่</h2>
            <form action={createCompany} className="row">
              <div className="fld sm">
                <label>รหัส Vansale</label>
                <input name="vansale_customer_code" placeholder="ST51132" required />
              </div>
              <div className="fld">
                <label>ชื่อบริษัท</label>
                <input name="name" placeholder="หจก. สีดาขนส่ง" required />
              </div>
              <div className="fld sm">
                <label>วงเงิน (บาท)</label>
                <input name="credit_limit" defaultValue="100000" />
              </div>
              <div className="fld sm">
                <label>เครดิตเทอม (วัน)</label>
                <input name="credit_term_days" defaultValue="30" />
              </div>
              <div className="fld">
                <label>โหมดตัดรับชำระ</label>
                <select name="allocation_mode" defaultValue="CONFIRM">
                  {MODES.map((m) => <option key={m} value={m}>{ALLOC_LABEL[m]}</option>)}
                </select>
              </div>
              <button type="submit">เพิ่ม</button>
            </form>
            <p className="note">
              ค่าตั้งต้น 100,000 บาท / 30 วัน เป็นค่า dummy ตามที่ตกลงกันไว้ก่อน
              ต้องแก้เป็นนโยบายจริงก่อนเปิดใช้งาน
            </p>
          </div>
        ))}

        <div className="card" style={{ padding: 0 }}>
          <table>
            <thead>
              <tr>
                <th>รหัส Vansale</th><th>บริษัท</th><th className="num">รถ</th>
                <th className="num">วงเงินตั้งต้น</th><th className="num">เทอม</th>
                <th>โหมด</th><th>สถานะ</th>{editable && <th></th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} style={r.active ? undefined : { opacity: 0.5 }}>
                  <td><span className="tag">{r.vansale_customer_code}</span></td>
                  <td>{r.name}</td>
                  <td className="num">{r.vehicle_count}</td>
                  <td className="num">{money(r.credit_limit)}</td>
                  <td className="num">{r.credit_term_days} วัน</td>
                  <td>{ALLOC_LABEL[r.allocation_mode] ?? r.allocation_mode}</td>
                  <td>{r.active ? 'ใช้งาน' : 'ปิด'}</td>
                  {editable && <td><a href={'/companies?edit=' + r.id}>แก้ไข</a></td>}
                </tr>
              ))}
              {rows.length === 0 && <tr><td colSpan={editable ? 8 : 7} className="empty">ยังไม่มีข้อมูล</td></tr>}
            </tbody>
          </table>
        </div>
      </main>
    </div>
  );
}

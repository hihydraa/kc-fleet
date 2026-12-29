import Nav from '@/components/Nav';
import SchemaBanner from '@/components/SchemaBanner';
import { requireUser, canEdit } from '@/lib/auth';
import { q } from '@/lib/db';
import { createVehicle, bulkAddVehicles, setVehicleStatus } from './actions';

export const dynamic = 'force-dynamic';

type Co = { id: string; name: string; vansale_customer_code: string };
type V = {
  id: string; plate: string; vehicle_type: string | null; status: string;
  company_name: string; company_id: string; epc: string | null; tid: string | null;
};

export default async function Vehicles({
  searchParams,
}: { searchParams: Promise<{ company?: string; untagged?: string }> }) {
  const me = await requireUser();
  const editable = canEdit(me);
  const sp = await searchParams;
  const where: string[] = [];
  const args: unknown[] = [];
  if (sp.company) { args.push(sp.company); where.push('v.company_id = $' + args.length); }
  if (sp.untagged === '1') where.push('t.id is null');

  const [companies, rows] = await Promise.all([
    q<Co>(`select id, name, vansale_customer_code from fleet_companies where active order by name`),
    q<V>(
    `select v.id, v.plate, v.vehicle_type, v.status,
            c.name as company_name, v.company_id, t.epc, t.tid
     from vehicles v
     join fleet_companies c on c.id = v.company_id
     left join vehicle_tags t on t.vehicle_id = v.id and t.unbound_at is null
     ${where.length ? 'where ' + where.join(' and ') : ''}
     order by c.name, v.plate`,
    args
    ),
  ]);

  return (
    <div className="shell">
      <Nav active="/vehicles" user={me} />
      <main>
        <SchemaBanner />
        <h1>ทะเบียนรถ</h1>
        <p className="lede">
          รถทุกคันที่จะเข้ามาเติมต้องอยู่ในนี้ก่อน ทะเบียนคือสิ่งที่พนักงานใช้ตาเทียบกับรถตรงหน้า
          จึงต้องตรงกับที่ติดบนรถจริง ไม่ใช่ชื่อเล่นที่ลูกค้าเรียกกันเอง
        </p>

        {editable && (<div className="card">
          <h2 style={{ marginTop: 0 }}>เพิ่มทีละคัน</h2>
          <form action={createVehicle} className="row">
            <div className="fld">
              <label>บริษัท</label>
              <select name="company_id" required defaultValue={sp.company ?? ''}>
                <option value="" disabled>เลือกบริษัท</option>
                {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div className="fld sm"><label>ทะเบียน</label><input name="plate" placeholder="81-4471 กส" required /></div>
            <div className="fld sm"><label>ประเภท</label><input name="vehicle_type" placeholder="รถเทรลเลอร์" /></div>
            <div className="fld"><label>หมายเหตุ</label><input name="note" /></div>
            <button type="submit">เพิ่ม</button>
          </form>
        </div>)}

        {editable && (<div className="card">
          <h2 style={{ marginTop: 0 }}>เพิ่มทีละหลายคัน</h2>
          <form action={bulkAddVehicles}>
            <div className="row" style={{ marginBottom: 10 }}>
              <div className="fld">
                <label>บริษัท</label>
                <select name="company_id" required defaultValue={sp.company ?? ''}>
                  <option value="" disabled>เลือกบริษัท</option>
                  {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div className="fld sm"><label>ประเภท</label><input name="vehicle_type" placeholder="รถเทรลเลอร์" /></div>
            </div>
            <label>วางทะเบียนทั้งหมด บรรทัดละคัน (วางจาก Excel ได้เลย)</label>
            <textarea name="plates" placeholder={'81-4471 กส\n82-1193 กส\n70-8802 มห'} />
            <div style={{ marginTop: 10 }}><button type="submit">เพิ่มทั้งหมด</button></div>
            <p className="note">ทะเบียนที่มีอยู่แล้วในบริษัทเดียวกันจะถูกข้าม ไม่สร้างซ้ำ</p>
          </form>
        </div>)}

        <h2>
          รายการรถ ({rows.length})
          {' · '}
          <a href="/vehicles">ทั้งหมด</a>
          {' · '}
          <a href="/vehicles?untagged=1">เฉพาะที่ยังไม่มีแท็ก</a>
        </h2>
        <div className="card" style={{ padding: 0 }}>
          <table>
            <thead>
              <tr>
                <th>ทะเบียน</th><th>บริษัท</th><th>ประเภท</th>
                <th>แท็ก (EPC)</th><th>TID</th><th>สถานะ</th>{editable && <th></th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((v) => (
                <tr key={v.id} style={v.status === 'ACTIVE' ? undefined : { opacity: 0.5 }}>
                  <td><b>{v.plate}</b></td>
                  <td>{v.company_name}</td>
                  <td>{v.vehicle_type ?? '—'}</td>
                  <td>{v.epc ? <span className="tag">{v.epc}</span>
                             : <span style={{ color: 'var(--bad)' }}>ยังไม่ผูก</span>}</td>
                  <td>{v.tid ? <span className="tag">{v.tid}</span> : '—'}</td>
                  <td>{v.status === 'ACTIVE' ? 'ใช้งาน' : 'พักใช้งาน'}</td>
                  {editable && <td>
                    <form action={setVehicleStatus}>
                      <input type="hidden" name="id" value={v.id} />
                      <input type="hidden" name="status" value={v.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE'} />
                      <button type="submit" className="link">
                        {v.status === 'ACTIVE' ? 'พักใช้งาน' : 'เปิดใช้งาน'}
                      </button>
                    </form>
                  </td>}
                </tr>
              ))}
              {rows.length === 0 && <tr><td colSpan={editable ? 7 : 6} className="empty">ไม่มีรถตามเงื่อนไขนี้</td></tr>}
            </tbody>
          </table>
        </div>
      </main>
    </div>
  );
}

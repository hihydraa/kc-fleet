import PortalNav from '../nav';
import { requirePortalUser } from '@/lib/portal-auth';
import { vehicles, recentFills } from '@/lib/portal-data';
import { money } from '@/lib/credit';

export const dynamic = 'force-dynamic';

export default async function PortalVehicles() {
  const me = await requirePortalUser();
  const [cars, fills] = await Promise.all([
    vehicles(me.company_id),
    recentFills(me.company_id, 60),
  ]);
  const byPlate = new Map<string, { n: number; litres: number; amount: number }>();
  for (const f of fills) {
    if (!f.plate) continue;
    const cur = byPlate.get(f.plate) ?? { n: 0, litres: 0, amount: 0 };
    cur.n += 1;
    cur.litres += Number(f.litres ?? 0);
    cur.amount += Number(f.amount ?? 0);
    byPlate.set(f.plate, cur);
  }

  return (
    <div className="pwrap">
      <PortalNav active="/portal/vehicles" user={me} />
      <main className="pmain">
        <h1>รถของ {me.company_name}</h1>
        <p className="lede">
          รถทุกคันที่ลงทะเบียนไว้กับ KCP และการเติมย้อนหลัง 30 วัน
          รถที่ยังไม่มีแท็กจะไม่ถูกระบบรู้จักที่หน้าลาน
        </p>

        <div className="card" style={{ padding: 0 }}>
          <table>
            <thead>
              <tr>
                <th>ทะเบียน</th><th>ประเภท</th><th>แท็ก</th>
                <th className="num">เติม 30 วัน</th><th className="num">ลิตรรวม</th>
                <th>เติมล่าสุด</th><th>สถานะ</th>
              </tr>
            </thead>
            <tbody>
              {cars.map((v) => (
                <tr key={v.id} style={v.status === 'ACTIVE' ? undefined : { opacity: 0.5 }}>
                  <td><b>{v.plate}</b></td>
                  <td>{v.vehicle_type ?? '—'}</td>
                  <td>
                    {v.epc
                      ? <span className="pill GREEN"><i />ผูกแล้ว</span>
                      : <span className="pill AMBER"><i />ยังไม่ผูก</span>}
                  </td>
                  <td className="num">{v.fills_30d}</td>
                  <td className="num">
                    {v.litres_30d ? Number(v.litres_30d).toLocaleString('th-TH') : '—'}
                  </td>
                  <td>{v.last_fill ? new Date(v.last_fill).toLocaleDateString('th-TH') : 'ยังไม่เคย'}</td>
                  <td>{v.status === 'ACTIVE' ? 'ใช้งาน' : 'พักใช้งาน'}</td>
                </tr>
              ))}
              {cars.length === 0 && <tr><td colSpan={7} className="empty">ยังไม่มีรถลงทะเบียน</td></tr>}
            </tbody>
          </table>
        </div>

        <h2>การเติมแยกรายคัน</h2>
        <div className="card" style={{ padding: 0 }}>
          <table>
            <thead>
              <tr><th>เวลา</th><th>ทะเบียน</th><th>หัวจ่าย</th><th className="num">ลิตร</th><th className="num">ยอด</th></tr>
            </thead>
            <tbody>
              {fills.slice(0, 40).map((f) => (
                <tr key={f.id}>
                  <td>{new Date(f.started_at).toLocaleString('th-TH')}</td>
                  <td><b>{f.plate ?? '—'}</b></td>
                  <td>{f.pump_code}</td>
                  <td className="num">{f.litres ? Number(f.litres).toLocaleString('th-TH') : '—'}</td>
                  <td className="num">{f.amount ? money(f.amount) : '—'}</td>
                </tr>
              ))}
              {fills.length === 0 && <tr><td colSpan={5} className="empty">ยังไม่มีรายการเติม</td></tr>}
            </tbody>
          </table>
        </div>
      </main>
    </div>
  );
}

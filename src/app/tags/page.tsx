import Nav from '@/components/Nav';
import SchemaBanner from '@/components/SchemaBanner';
import { requireUser, canEdit } from '@/lib/auth';
import { q } from '@/lib/db';
import { bindTag, unbindTag, nextEpc } from './actions';

export const dynamic = 'force-dynamic';

type Opt = { id: string; plate: string; company_name: string };
type Bound = {
  id: string; tid: string; epc: string; bound_at: string;
  plate: string; company_name: string; created_by: string | null;
};

export default async function Tags() {
  const me = await requireUser();
  const editable = canEdit(me);
  const [untagged, bound, suggested] = await Promise.all([
    q<Opt>(`
    select v.id, v.plate, c.name as company_name
    from vehicles v
    join fleet_companies c on c.id = v.company_id
    left join vehicle_tags t on t.vehicle_id = v.id and t.unbound_at is null
    where v.status = 'ACTIVE' and t.id is null
      order by c.name, v.plate`),
    q<Bound>(`
    select t.id, t.tid, t.epc, t.bound_at, v.plate, c.name as company_name, t.created_by
    from vehicle_tags t
    join vehicles v on v.id = t.vehicle_id
    join fleet_companies c on c.id = v.company_id
    where t.unbound_at is null
      order by t.bound_at desc`),
    editable ? nextEpc() : Promise.resolve(''),
  ]);

  return (
    <div className="shell">
      <Nav active="/tags" user={me} />
      <main>
        <SchemaBanner />
        <h1>ออกแท็ก RFID</h1>
        <p className="lede">
          ทำที่ออฟฟิศ ไม่ใช่หน้าลาน ลำดับคือ วางแท็กบนเครื่องเขียนตั้งโต๊ะ อ่าน TID ขึ้นมา
          เลือกรถ บันทึก แล้วค่อยเขียน EPC ลงแท็กและล็อกด้วยรหัสผ่าน สุดท้ายติดบนกระจกแล้วถ่ายรูปเก็บ
        </p>

        <div className="warnbox">
          <b>TID คือตัวตนจริง</b> — โรงงานเขียนมา แก้ไม่ได้ ไม่ซ้ำทั้งโลก ระบบใช้ TID ยืนยันตัวตน
          ส่วน EPC มีไว้ให้คนอ่านรู้เรื่องเท่านั้น ถ้ามีคนเขียน EPC ปลอมให้ตรงกับของเรา TID จะไม่ตรงและระบบจับได้
        </div>

        {editable && (<div className="card">
          <h2 style={{ marginTop: 0 }}>ผูกแท็กเข้ากับรถ</h2>
          <form action={bindTag} className="row">
            <div className="fld">
              <label>TID จากเครื่องอ่าน</label>
              <input name="tid" placeholder="E280116060000205..." required autoComplete="off" />
            </div>
            <div className="fld">
              <label>รถ (เฉพาะคันที่ยังไม่มีแท็ก)</label>
              <select name="vehicle_id" required defaultValue="">
                <option value="" disabled>เลือกรถ</option>
                {untagged.map((v) => (
                  <option key={v.id} value={v.id}>{v.plate} — {v.company_name}</option>
                ))}
              </select>
            </div>
            <div className="fld sm">
              <label>EPC ที่จะเขียน</label>
              <input name="epc" defaultValue={suggested} />
            </div>
            <div className="fld sm">
              <label>ผู้ทำรายการ</label>
              <input name="created_by" placeholder="ชื่อผู้ทำ" />
            </div>
            <button type="submit" disabled={untagged.length === 0}>ผูกแท็ก</button>
          </form>
          {untagged.length === 0 && (
            <p className="note">รถที่ใช้งานอยู่มีแท็กครบทุกคันแล้ว</p>
          )}
          <p className="note">
            ถ้า TID นี้ยังผูกอยู่กับรถคันอื่น ระบบจะไม่บันทึกให้ — ให้ถอนการผูกของเดิมพร้อมระบุเหตุผลก่อน
            เพื่อให้ประวัติบอกได้ว่าแท็กย้ายคันเมื่อไหร่และทำไม
          </p>
        </div>)}

        <h2>แท็กที่ใช้งานอยู่ ({bound.length})</h2>
        <div className="card" style={{ padding: 0 }}>
          <table>
            <thead>
              <tr>
                <th>EPC</th><th>TID</th><th>ทะเบียน</th><th>บริษัท</th>
                <th>ผูกเมื่อ</th><th>โดย</th>{editable && <th>ถอนการผูก</th>}
              </tr>
            </thead>
            <tbody>
              {bound.map((t) => (
                <tr key={t.id}>
                  <td><span className="tag">{t.epc}</span></td>
                  <td><span className="tag">{t.tid}</span></td>
                  <td><b>{t.plate}</b></td>
                  <td>{t.company_name}</td>
                  <td>{new Date(t.bound_at).toLocaleDateString('th-TH')}</td>
                  <td>{t.created_by ?? '—'}</td>
                  {editable && <td>
                    <form action={unbindTag} className="row" style={{ gap: 6 }}>
                      <input type="hidden" name="id" value={t.id} />
                      <input name="reason" placeholder="เหตุผล" style={{ width: 140 }} required />
                      <button type="submit" className="danger">ถอน</button>
                    </form>
                  </td>}
                </tr>
              ))}
              {bound.length === 0 && <tr><td colSpan={editable ? 7 : 6} className="empty">ยังไม่มีแท็กที่ผูกไว้</td></tr>}
            </tbody>
          </table>
        </div>
      </main>
    </div>
  );
}

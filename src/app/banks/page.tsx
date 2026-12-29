import Nav from '@/components/Nav';
import SchemaBanner from '@/components/SchemaBanner';
import { q } from '@/lib/db';
import { requireUser, canEdit } from '@/lib/auth';
import AddForm from './add-form';
import { setAccountActive } from './actions';

export const dynamic = 'force-dynamic';

type Acc = {
  id: string; bank_name: string; account_name: string; masked_account: string;
  last4: string | null; is_dummy: boolean; active: boolean; note: string | null;
};

export default async function Banks() {
  const me = await requireUser();
  const editable = canEdit(me);
  const rows = await q<Acc>(
    `select * from bank_accounts order by active desc, is_dummy desc, bank_name`
  );
  const dummiesActive = rows.filter((r) => r.active && r.is_dummy).length;

  return (
    <div className="shell">
      <Nav active="/banks" user={me} />
      <main>
        <SchemaBanner />
        <h1>บัญชีรับเงินของ KCP</h1>
        <p className="lede">
          ด่านที่กันไม่ให้ใครโอนเข้าบัญชีอื่นแล้วเอาสลิปมาขอวงเงิน ระบบจะรับสลิปเฉพาะที่โอนเข้าบัญชีในรายการนี้เท่านั้น
        </p>

        {dummiesActive > 0 && (
          <div className="warnbox">
            <b>ยังเป็นข้อมูลสมมติ {dummiesActive} บัญชี</b> — ใช้ทดสอบได้ แต่
            <b> ห้ามเปิดรับสลิปจริงจนกว่าจะใส่เลขบัญชีจริงและปิดบัญชีสมมติทั้งหมด</b>
          </div>
        )}

        <div className="card">
          <h2 style={{ marginTop: 0 }}>เก็บเฉพาะเลขที่ถูกปิดบางส่วน</h2>
          <p className="note" style={{ marginTop: 0 }}>
            สลิปแสดงเลขบัญชีแบบปิดบางตัวอยู่แล้ว เช่น <code>xxx-x-x1234-x</code>
            เราจึงเก็บแค่รูปแบบนั้น ไม่เก็บเลขบัญชีเต็ม เพราะเทียบได้เท่ากันแต่ข้อมูลอ่อนไหวน้อยกว่ามาก
            ถ้าฐานข้อมูลรั่ววันหนึ่ง สิ่งที่หลุดคือเลขที่เปิดเผยอยู่บนสลิปทุกใบอยู่แล้ว
          </p>
        </div>

        {editable && <AddForm />}

        <div className="card" style={{ padding: 0 }}>
          <table>
            <thead>
              <tr>
                <th>ธนาคาร</th><th>ชื่อบัญชี</th><th>เลขบัญชี (ปิดบางส่วน)</th>
                <th>ประเภท</th><th>สถานะ</th><th>หมายเหตุ</th>{editable && <th></th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((a) => (
                <tr key={a.id} style={a.active ? undefined : { opacity: 0.5 }}>
                  <td>{a.bank_name}</td>
                  <td>{a.account_name}</td>
                  <td><span className="tag">{a.masked_account}</span></td>
                  <td>
                    {a.is_dummy
                      ? <span className="pill AMBER"><i />ข้อมูลสมมติ</span>
                      : <span className="pill GREEN"><i />ของจริง</span>}
                  </td>
                  <td>{a.active ? 'ใช้งาน' : 'ปิด'}</td>
                  <td style={{ fontSize: 12, color: 'var(--dim)' }}>{a.note ?? '—'}</td>
                  {editable && (
                    <td>
                      <form action={setAccountActive}>
                        <input type="hidden" name="id" value={a.id} />
                        <input type="hidden" name="active" value={a.active ? 'false' : 'true'} />
                        <button type="submit" className="link">{a.active ? 'ปิด' : 'เปิด'}</button>
                      </form>
                    </td>
                  )}
                </tr>
              ))}
              {rows.length === 0 && (
                <tr><td colSpan={editable ? 7 : 6} className="empty">ยังไม่มีบัญชี</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </main>
    </div>
  );
}

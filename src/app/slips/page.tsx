import Practice from '../practice';
import Nav from '@/components/Nav';
import SchemaBanner from '@/components/SchemaBanner';
import { q } from '@/lib/db';
import { requireUser, canEdit } from '@/lib/auth';
import { money } from '@/lib/credit';
import { isMock } from '@/lib/easyslip';
import { whitelistIsDummy } from '@/lib/slip-guards';
import SubmitForm from './submit-form';

export const dynamic = 'force-dynamic';

type Slip = {
  id: string; trans_ref: string; amount: string; slip_datetime: string | null;
  sender_name: string | null; receiver_masked: string | null; verifier: string;
  status: string; reject_reason: string | null; created_at: string;
  company_name: string | null; submitted_by: string | null;
};

export default async function Slips({searchParams}: {searchParams: Promise<{practice?: string}>}) {
  const me = await requireUser();
  const editable = canEdit(me);
  if ((await searchParams).practice === '1') {
    return <div className="shell"><Nav active="/slips" user={me} /><main>
        <SchemaBanner /><Practice forecourt={false} /></main></div>;
  }

  const [rows, companies, dummy] = await Promise.all([
    q<Slip>(
      `select s.*, c.name as company_name
       from payment_slips s
       left join fleet_companies c on c.id = s.company_id
       order by s.created_at desc limit 100`
    ),
    q<{ id: string; name: string }>(
      `select id, name from fleet_companies where active order by name`
    ),
    whitelistIsDummy(),
  ]);

  const mock = isMock();

  return (
    <div className="shell">
      <Nav active="/slips" user={me} />
      <main>
        <h1>ตรวจสลิป</h1>
        <p><a href="/slips?practice=1">ทดลองด้วยข้อมูลจำลอง · ไม่บันทึกยอดจริง</a></p>
        <p className="lede">
          อัปโหลดสลิปโอนเงิน ระบบอ่านยอดและบัญชีปลายทางจากตัวสลิปเอง ไม่ใช่จากที่คนพิมพ์
          แล้วผ่านด่านสี่ชั้นก่อนจะนับว่าเป็นการชำระ
        </p>

        {(mock || dummy) && (
          <div className="warnbox">
            <b>ยังเป็นโหมดทดสอบ</b>
            <ul style={{ margin: '6px 0 0 18px' }}>
              {mock && <li>ยังไม่ได้ตั้ง <code>EASYSLIP_API_KEY</code> — ระบบสร้างผลตรวจจำลองจากไฟล์ที่อัปโหลด ไม่ได้อ่านสลิปจริง</li>}
              {dummy && <li>บัญชีรับเงินยังเป็นข้อมูลสมมติ (ดูหน้า <b>บัญชีรับเงิน</b>)</li>}
            </ul>
          </div>
        )}

        <div className="card">
          <h2 style={{ marginTop: 0 }}>ด่านที่สลิปต้องผ่าน</h2>
          <ol style={{ margin: '0 0 0 18px', fontSize: 13, lineHeight: 1.85 }}>
            <li><b>ห้ามซ้ำ</b> — เลขอ้างอิงรายการต้องไม่เคยถูกใช้ ตัวที่กันจริงคือ unique index ในฐานข้อมูลเรา ไม่ใช่สัญญาณจากผู้ให้บริการ</li>
            <li><b>บัญชีปลายทางต้องเป็นของ KCP</b> — ไม่งั้นโอนเข้าบัญชีใครก็ได้แล้วเอาสลิปมาขอวงเงิน</li>
            <li><b>ยอดเงินเอาจากสลิป</b> — ไม่เอาจากช่องที่ลูกค้าพิมพ์</li>
            <li><b>สลิปต้องไม่เก่าเกิน 7 วัน</b> — สลิปเก่ามักเป็นรายการที่เคลียร์ไปแล้ว เอากลับมาขอวงเงินใหม่</li>
          </ol>
        </div>

        {editable && <SubmitForm companies={companies} />}

        <h2>สลิปที่ส่งเข้ามา ({rows.length})</h2>
        <div className="card" style={{ padding: 0 }}>
          <table>
            <thead>
              <tr>
                <th>เวลา</th><th>เลขอ้างอิง</th><th>บริษัท</th>
                <th className="num">ยอด</th><th>เข้าบัญชี</th><th>ผล</th><th>ที่มา</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((s) => (
                <tr key={s.id}>
                  <td>{new Date(s.created_at).toLocaleString('th-TH')}</td>
                  <td><span className="tag">{s.trans_ref}</span></td>
                  <td>{s.company_name ?? '—'}</td>
                  <td className="num"><b>{money(s.amount)}</b></td>
                  <td>{s.receiver_masked ?? '—'}</td>
                  <td>
                    {s.status === 'ACCEPTED'
                      ? <span className="pill GREEN"><i />ผ่าน</span>
                      : <>
                          <span className="pill RED"><i />ไม่ผ่าน</span>
                          <div style={{ fontSize: 11.5, color: 'var(--dim)', marginTop: 3 }}>
                            {s.reject_reason}
                          </div>
                        </>}
                  </td>
                  <td style={{ fontSize: 11.5, color: 'var(--dim)' }}>
                    {s.verifier === 'mock' ? 'จำลอง' : 'EasySlip'}<br />{s.submitted_by}
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr><td colSpan={7} className="empty">ยังไม่มีสลิปส่งเข้ามา</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="note">
          สลิปที่ไม่ผ่านก็ถูกเก็บไว้ด้วย เพื่อให้ตอบลูกค้าได้ว่าทำไมใบนั้นถูกปฏิเสธ
        </p>
      </main>
    </div>
  );
}

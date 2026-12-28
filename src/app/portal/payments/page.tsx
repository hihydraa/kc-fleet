import PortalNav from '../nav';
import { requirePortalUser } from '@/lib/portal-auth';
import { payments } from '@/lib/portal-data';
import { money } from '@/lib/credit';

export const dynamic = 'force-dynamic';

const STEP: Record<string, { label: string; pill: string }> = {
  DRAFT:     { label: 'รอฝ่ายบัญชีตรวจ', pill: 'AMBER' },
  CONFIRMED: { label: 'บัญชียืนยันแล้ว รอบันทึกใบรับชำระ', pill: 'AMBER' },
  KEYED:     { label: 'บันทึกใบรับชำระแล้ว', pill: 'GREEN' },
  REJECTED:  { label: 'ยกเลิก', pill: 'RED' },
  CANCELLED: { label: 'ยกเลิก', pill: 'RED' },
};

export default async function PortalPayments() {
  const me = await requirePortalUser();
  const rows = await payments(me.company_id);

  return (
    <div className="pwrap">
      <PortalNav active="/portal/payments" user={me} />
      <main className="pmain">
        <h1>ประวัติการชำระ</h1>
        <p className="lede">
          ทุกสลิปที่แจ้งเข้ามา ทั้งที่ผ่านและไม่ผ่าน พร้อมสถานะว่าเดินไปถึงขั้นไหนแล้ว
        </p>

        <div className="ptable">
          <table>
            <thead>
              <tr>
                <th>วันที่แจ้ง</th><th>เลขอ้างอิง</th><th className="num">ยอด</th>
                <th>ผลตรวจสลิป</th><th>สถานะ</th><th>เลขใบรับชำระ</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => {
                const step = p.draft_status ? STEP[p.draft_status] : null;
                return (
                  <tr key={p.id}>
                    <td className="lead">{new Date(p.created_at).toLocaleString('th-TH')}</td>
                    <td data-label="เลขอ้างอิง"><span className="tag">{p.trans_ref}</span></td>
                    <td className="num" data-label="ยอด"><b>{money(p.amount)}</b></td>
                    <td data-label="ผลตรวจสลิป">
                      {p.status === 'ACCEPTED'
                        ? <span className="pill GREEN"><i />ผ่าน</span>
                        : <>
                            <span className="pill RED"><i />ไม่ผ่าน</span>
                            <div style={{ fontSize: 11.5, color: 'var(--dim)', marginTop: 3 }}>
                              {p.reject_reason}
                            </div>
                          </>}
                    </td>
                    <td data-label="สถานะ">
                      {step
                        ? <span className={'pill ' + step.pill}><i />{step.label}</span>
                        : p.status === 'ACCEPTED' ? '—' : ''}
                    </td>
                    <td data-label="เลขใบรับชำระ">{p.vansale_receipt_no ?? '—'}</td>
                  </tr>
                );
              })}
              {rows.length === 0 && <tr><td colSpan={6} className="empty">ยังไม่มีการแจ้งชำระ</td></tr>}
            </tbody>
          </table>
        </div>
        <p className="note">
          สลิปที่ไม่ผ่านจะมีเหตุผลกำกับไว้เสมอ ถ้าไม่เข้าใจเหตุผล ติดต่อฝ่ายบัญชีของ KCP ได้
        </p>
      </main>
    </div>
  );
}

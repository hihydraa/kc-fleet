import PortalNav from '../nav';
import { requirePortalUser, canPay } from '@/lib/portal-auth';
import { overview, openInvoices, paidInvoices } from '@/lib/portal-data';
import { money } from '@/lib/credit';
import PayForm from './pay-form';

export const dynamic = 'force-dynamic';

export default async function PortalInvoices() {
  const me = await requirePortalUser();
  const [ov, open, paid] = await Promise.all([
    overview(me.company_id),
    openInvoices(me.company_id),
    paidInvoices(me.company_id),
  ]);

  return (
    <div className="pwrap">
      <PortalNav active="/portal/invoices" user={me} />
      <main className="pmain">
        <h1>บิลและชำระเงิน</h1>
        <p className="lede">
          เลือกบิลที่ต้องการชำระ โอนเงินตามยอดรวม แล้วแนบสลิป วงเงินจะคืนให้ทันทีที่สลิปผ่านการตรวจ
          ไม่ต้องรอฝ่ายบัญชี
        </p>

        {canPay(me) ? (
          <PayForm
            invoices={open.map((i) => ({
              document_no: i.document_no,
              outstanding: Number(i.outstanding),
              doc_date: i.doc_date,
              overdue_days: i.overdue_days,
              pending: Boolean(i.pending_status),
            }))}
            available={Number(ov?.available ?? 0)}
          />
        ) : (
          <>
            <div className="warnbox">
              บัญชีของคุณดูข้อมูลได้อย่างเดียว การแจ้งชำระต้องใช้บัญชีเจ้าของหรือบัญชี
            </div>
            {/* A view-only account still needs the outstanding bills: that is
                the main thing they come here for. Only the payment form goes. */}
            <h2>บิลที่ค้างชำระ</h2>
            <div className="ptable">
              <table>
                <thead>
                  <tr>
                    <th>เลขที่บิล</th><th>วันที่</th><th>ครบกำหนด</th>
                    <th className="num">ยอดค้าง</th><th>สถานะ</th>
                  </tr>
                </thead>
                <tbody>
                  {open.map((i) => (
                    <tr key={i.id}>
                      <td className="lead">{i.document_no}</td>
                      <td data-label="วันที่">{i.doc_date ? new Date(i.doc_date).toLocaleDateString('th-TH') : '—'}</td>
                      <td data-label="ครบกำหนด">
                        {i.due_date ? new Date(i.due_date).toLocaleDateString('th-TH') : '—'}
                        {i.overdue_days > 0 && (
                          <span style={{ color: 'var(--bad)', fontSize: 11.5 }}> (+{i.overdue_days} วัน)</span>
                        )}
                      </td>
                      <td className="num" data-label="ยอดค้าง"><b>{money(i.outstanding)}</b></td>
                      <td data-label="สถานะ">
                        {i.pending_status
                          ? <span className="pill AMBER"><i />แจ้งชำระแล้ว รอบัญชี</span>
                          : i.overdue_days > 0
                            ? <span className="pill RED"><i />เกินกำหนด</span>
                            : <span className="pill GREEN"><i />ยังไม่ถึงกำหนด</span>}
                      </td>
                    </tr>
                  ))}
                  {open.length === 0 && <tr><td colSpan={5} className="empty">ไม่มีบิลค้างชำระ</td></tr>}
                </tbody>
              </table>
            </div>
          </>
        )}

        <h2>บิลที่ชำระแล้ว</h2>
        <div className="ptable">
          <table>
            <thead>
              <tr><th>เลขที่บิล</th><th>วันที่</th><th className="num">มูลค่า</th><th className="num">ชำระแล้ว</th></tr>
            </thead>
            <tbody>
              {paid.map((i) => (
                <tr key={i.id}>
                  <td className="lead">{i.document_no}</td>
                  <td data-label="วันที่">{i.doc_date ? new Date(i.doc_date).toLocaleDateString('th-TH') : '—'}</td>
                  <td className="num" data-label="มูลค่า">{money(i.amount)}</td>
                  <td className="num" data-label="ชำระแล้ว">{money(i.paid)}</td>
                </tr>
              ))}
              {paid.length === 0 && <tr><td colSpan={4} className="empty">ยังไม่มีบิลที่ชำระแล้ว</td></tr>}
            </tbody>
          </table>
        </div>
      </main>
    </div>
  );
}

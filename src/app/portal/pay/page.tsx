import { redirect } from 'next/navigation';
import QRCode from 'qrcode';
import Nav from '../nav';
import { requirePortalUser } from '@/lib/portal-auth';
import { liveIntent, recentlySettled, IntentsNotInstalled } from '@/lib/intents';
import { invoicesByDocs } from '@/lib/portal-data';
import SlipForm from './slip-form';
import Countdown from './countdown';

export const dynamic = 'force-dynamic';

const baht = (n: number | string) =>
  Number(n).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default async function Pay() {
  const me = await requirePortalUser();
  let intent;
  try {
    intent = await liveIntent(me.company_id);
  } catch (e) {
    if (!(e instanceof IntentsNotInstalled)) throw e;
    return (
      <div className="pwrap">
        <Nav active="/portal/invoices" user={me} />
        <main className="pmain">
          <h1>หน้าชำระเงินยังใช้ไม่ได้</h1>
          <div className="warnbox">
            <b>ฐานข้อมูลยังไม่มีตารางใบแจ้งชำระ</b>
            <div style={{ marginTop: 6 }}>
              ระบบเพิ่งอัปเดต แต่ยังไม่ได้ติดตั้งตารางใหม่ กรุณาแจ้งผู้ดูแลระบบให้เปิดหน้า
              {' '}<span className="mono">/setup</span>{' '}แล้วกดรันอัปเดตฐานข้อมูล
              บิลและวงเงินของคุณไม่ได้รับผลกระทบ
            </div>
          </div>
          <p className="note"><a href="/portal">กลับหน้าภาพรวม</a></p>
        </main>
      </div>
    );
  }

  // No live request, but one settled a moment ago: this is the customer who
  // has just paid. Show them the receipt instead of bouncing them to the bill
  // list, which reads as though nothing happened.
  if (!intent) {
    const done = await recentlySettled(me.company_id);
    if (!done) redirect('/portal/invoices');

    const paid = Number(done.paid_amount ?? done.amount);
    const over = Math.round(paid * 100) - Math.round(Number(done.amount) * 100);
    const covered = await invoicesByDocs(me.company_id, done.doc_numbers);
    return (
      <div className="pwrap">
        <Nav active="/portal/invoices" user={me} />
        <main className="pmain">
          <h1>รับการชำระแล้ว</h1>
          <div className="paidcard">
            <div className="tick" aria-hidden="true">✓</div>
            <div>
              <b>{baht(paid)} บาท</b>
              <span>
                เลขอ้างอิง {done.reference} ·{' '}
                {new Date(done.settled_at!).toLocaleString('th-TH')}
              </span>
            </div>
          </div>
          <p className="lede">
            วงเงินของบริษัทถูกคืนให้ทันทีแล้ว ไม่ต้องรอฝ่ายบัญชี
            ส่วนการตัดบิลในระบบบัญชีจะตามมาทีหลัง สถานะติดตามได้ที่หน้าประวัติการชำระ
            {over > 0 && (
              <> · โอนเกินมา {baht(over / 100)} บาท เก็บเป็นเครดิตไว้ตัดบิลถัดไป</>
            )}
          </p>
          {covered.length > 0 && (
            <>
              <h2>บิลที่แจ้งชำระ</h2>
              <div className="ptable">
                <table>
                  <thead><tr><th>เลขที่บิล</th><th className="num">ยอด</th></tr></thead>
                  <tbody>
                    {covered.map((b) => (
                      <tr key={b.document_no}>
                        <td className="lead">{b.document_no}</td>
                        <td className="num" data-label="ยอด">{baht(b.outstanding)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
          <p className="note">
            <a href="/portal">กลับหน้าภาพรวม</a> · <a href="/portal/payments">ดูประวัติการชำระ</a>
          </p>
        </main>
      </div>
    );
  }

  const [svg, bills] = await Promise.all([
    QRCode.toString(intent.qr_payload, {
      type: 'svg', margin: 1, width: 280, errorCorrectionLevel: 'M',
    }),
    invoicesByDocs(me.company_id, intent.doc_numbers),
  ]);

  return (
    <div className="pwrap">
      <Nav active="/portal/invoices" user={me} />
      <main className="pmain">
        <h1>สแกนเพื่อโอน</h1>
        <p className="lede">
          QR นี้ตรึงยอดไว้แล้ว ไม่ต้องพิมพ์จำนวนเงินเอง โอนเสร็จแล้วแนบสลิปด้านล่างได้ทันที
        </p>

        {!intent.payee_is_real && (
          <div className="warnbox">
            <b>QR นี้ยังโอนเงินไม่ได้</b> — ยังไม่ได้ตั้งค่าพร้อมเพย์จริงของ KCP
            ระบบจึงสร้างรหัสที่ถูกรูปแบบแต่ปลายทางว่างไว้ เพื่อให้ทดสอบขั้นตอนได้โดยไม่มีเงินออกจริง
          </div>
        )}

        <div className="qrcard">
          <div className="qrbox" dangerouslySetInnerHTML={{ __html: svg }} />
          <div className="qrside">
            <span>ยอดที่ต้องโอน</span>
            <b>{baht(intent.amount)}<small> บาท</small></b>
            <dl>
              <dt>ผู้รับเงิน</dt><dd>{intent.payee_label}</dd>
              <dt>เลขอ้างอิง</dt><dd className="mono">{intent.reference}</dd>
              <dt>จำนวนบิล</dt><dd>{bills.length} ใบ</dd>
            </dl>
            <Countdown seconds={intent.seconds_left} />
          </div>
        </div>

        <h2>บิลที่ใบแจ้งนี้ครอบคลุม</h2>
        <div className="ptable">
          <table>
            <thead><tr><th>เลขที่บิล</th><th>วันที่</th><th className="num">ยอด</th></tr></thead>
            <tbody>
              {bills.map((b) => (
                <tr key={b.document_no}>
                  <td className="lead">{b.document_no}</td>
                  <td data-label="วันที่">
                    {b.doc_date ? new Date(b.doc_date).toLocaleDateString('th-TH') : '—'}
                  </td>
                  <td className="num" data-label="ยอด">{baht(b.outstanding)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <SlipForm amount={Number(intent.amount)} reference={intent.reference} />
      </main>
    </div>
  );
}

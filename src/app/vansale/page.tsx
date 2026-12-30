import { requireUser } from '@/lib/auth';

import Nav from '@/components/Nav';
import SchemaBanner from '@/components/SchemaBanner';
import { receiptTodo, ready, keyedHistory } from '@/lib/vansale-receipt';
import ConfirmForm from './confirm-form';

export const dynamic = 'force-dynamic';

const baht = (v: string | null) =>
  v === null ? '—' : Number(v).toLocaleString('th-TH', { minimumFractionDigits: 2 });

export default async function VansaleReceipts() {
  const me = await requireUser();
  const editable = me.role !== 'VIEWER';
  const [rows, history] = await Promise.all([receiptTodo(), keyedHistory()]);

  const si = ready(rows, 'SI');
  const sj = ready(rows, 'SJ');
  const blocked = rows.filter((r) => r.blocked);

  const group = (type: 'SI' | 'SJ', list: typeof si, title: string) =>
    list.length === 0 ? null : (
      <div className="card" key={type}>
        <h2 style={{ marginTop: 0 }}>{title} · {list.length} บิล</h2>
        <table className="ptable">
          <thead>
            <tr>
              <th>เลขที่เอกสาร</th><th>บริษัท</th>
              <th style={{ textAlign: 'right' }}>จำนวนเงิน</th><th>อ้างอิงสลิป</th>
            </tr>
          </thead>
          <tbody>
            {list.map((r) => (
              <tr key={r.id}>
                <td data-label="เลขที่เอกสาร"><b>{r.document_no}</b></td>
                <td data-label="บริษัท">{r.company_name ?? '—'}</td>
                <td data-label="จำนวนเงิน" style={{ textAlign: 'right' }}>{baht(r.amount)}</td>
                <td data-label="อ้างอิงสลิป">{r.trans_ref ?? '—'}</td>
              </tr>
            ))}
            <tr>
              <td colSpan={2}><b>รวม</b></td>
              <td style={{ textAlign: 'right' }}>
                <b>{baht(String(list.reduce((a, r) => a + Number(r.amount), 0)))}</b>
              </td>
              <td />
            </tr>
          </tbody>
        </table>

        {editable && (
          <>
            <p className="vssteps">
              <b>1.</b> ดาวน์โหลดไฟล์ · <b>2.</b> เปิดดูให้แน่ใจก่อน ·{' '}
              <b>3.</b> อัปโหลดที่ Vansale → PC → นำเข้ารับชำระหนี้ ·{' '}
              <b>4.</b> กลับมาบันทึกผลที่นี่
            </p>
            <div className="vsbtns">
              <a className="dl" href={`/vansale/csv?type=${type}`}>
                ดาวน์โหลด CSV ({list.length} บรรทัด)
              </a>
              {list.length > 1 && (
                <a className="dl ghost" href={`/vansale/csv?type=${type}&one=1`}>
                  เอาแค่บรรทัดเดียวไปลองก่อน
                </a>
              )}
            </div>
            <ConfirmForm type={type} count={list.length} />
          </>
        )}
      </div>
    );

  return (
    <div className="shell">
      <Nav active="/vansale" user={me} />
      <main>
        <SchemaBanner />
        <h1>นำเข้ารับชำระเข้า Vansale</h1>
      <p className="lede">
        สร้างไฟล์ให้ตามรูปแบบที่หน้า &ldquo;นำเข้ารับชำระหนี้&rdquo; ของ Vansale กำหนด
        ระบบนี้<b>ไม่ได้เขียนอะไรลง Vansale เอง</b> — คนเป็นผู้อัปโหลด
        และ Vansale จะลงวันที่เอกสารเป็น<b>วันที่อัปโหลด</b> ไม่ใช่วันที่เงินเข้า
      </p>

      {/* ยืนยันผลไว้ระดับหน้า ไม่ใช่ในการ์ด เพราะการ์ดจะหายไปพร้อมกับความสำเร็จ */}
      {history[0] && Number(history[0].seconds_ago) < 300 && (
        <div className="vsdone">
          นำเข้าชุด <b>{history[0].batch}</b> สำเร็จแล้ว {history[0].lines} รายการ
          รวม {history[0].total} บาท — <b>ไม่ต้องอัปโหลดไฟล์เดิมซ้ำ</b>
        </div>
      )}

      {si.length === 0 && sj.length === 0 && (
        <div className="card"><p style={{ margin: 0 }}>ยังไม่มีรายการรอนำเข้า</p></div>
      )}
      {group('SI', si, 'ขายเชื่อ (SI → RI)')}
      {group('SJ', sj, 'ขายเชื่อ ยกเว้นภาษี (SJ → RJ)')}

      {blocked.length > 0 && (
        <div className="card">
          <h2 style={{ marginTop: 0 }}>ต้องคีย์เองที่ Vansale · {blocked.length} บิล</h2>
          <p className="lede" style={{ marginBottom: 12 }}>
            Vansale รับเฉพาะยอดที่ตรงกับยอดค้างพอดี บิลเหล่านี้จึงใส่ในไฟล์ไม่ได้
            ต้องเปิดหน้ารับชำระหนี้แล้วคีย์ทีละใบ
          </p>
          <table className="ptable">
            <thead>
              <tr>
                <th>เลขที่เอกสาร</th><th>บริษัท</th>
                <th style={{ textAlign: 'right' }}>ยอดที่ตัด</th><th>เหตุผล</th>
              </tr>
            </thead>
            <tbody>
              {blocked.map((r) => (
                <tr key={r.id}>
                  <td data-label="เลขที่เอกสาร"><b>{r.document_no}</b></td>
                  <td data-label="บริษัท">{r.company_name ?? '—'}</td>
                  <td data-label="ยอดที่ตัด" style={{ textAlign: 'right' }}>{baht(r.amount)}</td>
                  <td data-label="เหตุผล">{r.blocked}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {history.length > 0 && (
        <div className="card">
          <h2 style={{ marginTop: 0 }}>นำเข้าไปแล้ว</h2>
          <table className="ptable">
            <thead>
              <tr>
                <th>ชุดที่</th><th style={{ textAlign: 'right' }}>บิล</th>
                <th style={{ textAlign: 'right' }}>รวม</th><th>โดย</th><th>เมื่อ</th>
              </tr>
            </thead>
            <tbody>
              {history.map((h) => (
                <tr key={h.batch}>
                  <td data-label="ชุดที่">{h.batch}</td>
                  <td data-label="บิล" style={{ textAlign: 'right' }}>{h.lines}</td>
                  <td data-label="รวม" style={{ textAlign: 'right' }}>{h.total}</td>
                  <td data-label="โดย">{h.who}</td>
                  <td data-label="เมื่อ">{h.at}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      </main>
    </div>
  );
}

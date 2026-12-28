'use client';

import { useActionState, useState } from 'react';
import { submitPayment, type PayState } from '../actions';

type Inv = {
  document_no: string; outstanding: number; doc_date: string | null;
  overdue_days: number; pending: boolean;
};

const baht = (n: number) => n.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function PayForm({ invoices, available }: { invoices: Inv[]; available: number }) {
  // Oldest first is pre-ticked, which is also how the office allocates. A
  // customer who wants a different set has to choose it deliberately.
  const [picked, setPicked] = useState<Set<string>>(
    () => new Set(invoices.filter((i) => !i.pending).map((i) => i.document_no))
  );
  const [state, action, pending] = useActionState<PayState, FormData>(submitPayment, null);

  const toggle = (doc: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(doc)) next.delete(doc); else next.add(doc);
      return next;
    });

  const chosen = invoices.filter((i) => picked.has(i.document_no));
  const total = chosen.reduce((s, i) => s + i.outstanding, 0);
  const skippedOverdue = invoices.filter((i) => i.overdue_days > 0 && !picked.has(i.document_no));

  return (
    <form action={action} className="card">
      <h2 style={{ marginTop: 0 }}>เลือกบิลที่จะชำระ</h2>

      {invoices.length === 0 ? (
        <p className="empty" style={{ padding: 0 }}>ไม่มีบิลค้างชำระ</p>
      ) : (
        <>
          <div className="ptable"><table className="picks">
            <thead>
              <tr>
                <th style={{ width: 34 }}></th><th>เลขที่บิล</th><th>วันที่</th>
                <th>ครบกำหนด</th><th className="num">ยอดค้าง</th>
              </tr>
            </thead>
            <tbody>
              {invoices.map((i) => (
                <tr key={i.document_no} className={i.pending ? 'dim' : undefined}>
                  <td className="pick">
                    <input
                      type="checkbox" name="doc" value={i.document_no}
                      checked={picked.has(i.document_no)}
                      onChange={() => toggle(i.document_no)}
                      disabled={i.pending}
                      style={{ width: 'auto' }}
                    />
                  </td>
                  <td className="lead">{i.document_no}</td>
                  <td data-label="วันที่">{i.doc_date ? new Date(i.doc_date).toLocaleDateString('th-TH') : '—'}</td>
                  <td data-label="ครบกำหนด">
                    {i.overdue_days > 0
                      ? <span style={{ color: 'var(--bad)', fontWeight: 600 }}>เกิน {i.overdue_days} วัน</span>
                      : 'ยังไม่ถึงกำหนด'}
                  </td>
                  <td className="num" data-label="ยอดค้าง">
                    {baht(i.outstanding)}
                    {i.pending && <div style={{ fontSize: 11, color: 'var(--warn)' }}>แจ้งชำระแล้ว</div>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table></div>

          <div className="paymark">
            <span>ยอดที่ต้องโอน</span>
            <b>{baht(total)} บาท</b>
            <em>{chosen.length} บิล</em>
          </div>
          <p className="note" style={{ marginTop: 4 }}>
            ชำระได้ทีละใบเต็มจำนวน ยังไม่รองรับการชำระบางส่วนของบิลเดียว
            ถ้าต้องการชำระบางส่วน กรุณาติดต่อฝ่ายบัญชี
          </p>

          {skippedOverdue.length > 0 && (
            <div className="warnbox" style={{ marginTop: 12 }}>
              <b>ยังไม่ได้เลือกบิลที่เกินกำหนด {skippedOverdue.length} ใบ</b>
              {' '}({skippedOverdue.map((i) => i.document_no).join(', ')})
              <div style={{ marginTop: 8 }}>
                <label>เหตุผลที่ยังไม่ชำระบิลเหล่านี้ (จำเป็น)</label>
                <input name="skip_reason" placeholder="เช่น รอตรวจสอบปริมาณกับใบส่งของ" required />
              </div>
            </div>
          )}

          <div className="filebox" style={{ marginTop: 14 }}>
            <label>แนบสลิปโอนเงิน</label>
            <input type="file" name="slip" accept="image/*,.pdf" required />
          </div>
          <button type="submit" className="bigbtn" disabled={pending || chosen.length === 0}>
            {pending ? 'กำลังตรวจสลิป…' : 'แจ้งชำระ ' + baht(total) + ' บาท'}
          </button>

          <p className="note">
            วงเงินที่ใช้ได้ตอนนี้ {baht(available)} บาท · ระบบอ่านยอดเงินจากสลิปเอง
            ถ้ายอดในสลิปไม่ตรงกับบิลที่เลือก ฝ่ายบัญชีจะเป็นผู้ปรับให้
          </p>
        </>
      )}

      {state && (
        <div className={'payresult ' + (state.ok ? 'ok' : 'bad')}>
          <b>{state.message}</b>
          {state.amount !== undefined && <> · {baht(state.amount)} บาท</>}
          {state.detail && <div style={{ marginTop: 4, opacity: 0.85 }}>{state.detail}</div>}
        </div>
      )}
    </form>
  );
}

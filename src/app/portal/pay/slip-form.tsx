'use client';

import { useActionState } from 'react';
import { submitPayment, abandonPayment, type PayState } from '../actions';

const baht = (n: number) =>
  n.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function SlipForm({ amount, reference }: { amount: number; reference: string }) {
  const [state, action, pending] = useActionState<PayState, FormData>(submitPayment, null);

  if (state?.ok) {
    return (
      <div className="payresult ok" style={{ marginTop: 18 }}>
        <b>{state.message}</b>
        {state.amount !== undefined && <> · {baht(state.amount)} บาท</>}
        {state.detail && <div style={{ marginTop: 4, opacity: 0.85 }}>{state.detail}</div>}
        <div style={{ marginTop: 10 }}>
          <a href="/portal">กลับหน้าภาพรวม</a> · <a href="/portal/payments">ดูประวัติการชำระ</a>
        </div>
      </div>
    );
  }

  return (
    <>
      <form action={action} className="card" style={{ marginTop: 18 }}>
        <h2 style={{ marginTop: 0 }}>แนบสลิปหลังโอนแล้ว</h2>
        <p className="note" style={{ marginTop: 0 }}>
          ระบบอ่านยอดจากสลิปแล้วเทียบกับ {baht(amount)} บาทของใบแจ้งนี้
          โอนเกินได้ ส่วนเกินจะเก็บเป็นเครดิตไว้ตัดบิลถัดไป แต่ถ้าโอนไม่ครบจะยังไม่คืนวงเงินให้
        </p>

        <div className="filebox">
          <label>สลิปโอนเงิน</label>
          <input type="file" name="slip" accept="image/*,.pdf" required />
        </div>
        <button type="submit" className="bigbtn" disabled={pending}>
          {pending ? 'กำลังตรวจสลิป…' : 'ส่งสลิป ยืนยันการโอน'}
        </button>

        {state && !state.ok && (
          <div className="payresult bad">
            <b>{state.message}</b>
            {state.detail && <div style={{ marginTop: 4, opacity: 0.85 }}>{state.detail}</div>}
          </div>
        )}
      </form>

      <form action={abandonPayment} style={{ marginTop: 10, textAlign: 'center' }}>
        <button type="submit" className="linkbtn">ยกเลิกใบแจ้งนี้ · กลับไปเลือกบิลใหม่</button>
      </form>
      <p className="note" style={{ textAlign: 'center' }}>เลขอ้างอิง {reference}</p>
    </>
  );
}

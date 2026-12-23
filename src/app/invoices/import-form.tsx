'use client';

import { useActionState } from 'react';
import { importInvoices } from './actions';

export default function ImportForm() {
  const [msg, action, pending] = useActionState(importInvoices, null);
  const ok = msg?.startsWith('OK:');

  return (
    <div className="card">
      <h2 style={{ marginTop: 0 }}>นำเข้าบิลจากรายงาน Vansale</h2>
      <form action={action}>
        <label>
          เปิด <b>รายงานตรวจสอบ → สถานะ ขายเชื่อ</b> ใน Vansale เลือกช่วงวันที่ กดส่งออก
          แล้วคัดลอกทั้งตารางรวมหัวตารางมาวางที่นี่ (วางจาก Excel ได้เลย)
        </label>
        <textarea
          name="csv"
          placeholder={'เลขที่เอกสาร\tวันที่\tรหัสลูกค้า\tชื่อลูกค้า\tมูลค่า\tยอดชำระ\tยอดค้างชำระ\tสถานะการชำระ\tเครดิตเทอม (วัน)\tเกินกำหนด (วัน)\nSIA1261200001\t01/12/2569\tST51132\tหจก. สีดาขนส่ง\t20,314.10\t20,314.10\t0.00\tชำระแล้ว\t30\t0'}
        />
        <div style={{ marginTop: 10 }}>
          <button type="submit" disabled={pending}>{pending ? 'กำลังนำเข้า…' : 'นำเข้า'}</button>
        </div>
      </form>
      {msg && (
        <p style={{ fontSize: 12.5, marginTop: 10, color: ok ? 'var(--ok)' : 'var(--bad)' }}>
          {ok ? msg.slice(3) : msg}
        </p>
      )}
      <p className="note">
        นำเข้าซ้ำได้ บิลเลขเดิมจะถูกอัปเดตทับไม่ใช่สร้างใหม่ จึงวางรายงานทั้งเดือนซ้ำทุกวันได้
        ขั้นต่อไปคือให้ worker ส่งเข้ามาเองที่ <code>POST /api/vansale/invoices</code> แทนการวางมือ
      </p>
    </div>
  );
}

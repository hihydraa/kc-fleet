'use client';

import { useActionState } from 'react';
import { addAccount } from './actions';

export default function AddForm() {
  const [err, action, pending] = useActionState(addAccount, null);
  return (
    <div className="card">
      <h2 style={{ marginTop: 0 }}>เพิ่มบัญชีจริง</h2>
      <form action={action} className="row">
        <div className="fld sm"><label>ธนาคาร</label><input name="bank_name" placeholder="กสิกรไทย" required /></div>
        <div className="fld"><label>ชื่อบัญชี</label><input name="account_name" placeholder="บจก. เคซี ปิโตรเลียม" required /></div>
        <div className="fld sm"><label>เลขบัญชีอย่างที่สลิปแสดง</label><input name="masked_account" placeholder="xxx-x-x1234-x" required /></div>
        <div className="fld"><label>หมายเหตุ</label><input name="note" /></div>
        <button type="submit" disabled={pending}>{pending ? 'กำลังเพิ่ม…' : 'เพิ่ม'}</button>
      </form>
      {err && <p style={{ color: 'var(--bad)', fontSize: 12.5, marginTop: 10 }}>{err}</p>}
      <p className="note">
        คัดลอกเลขมาจากสลิปจริงใบหนึ่งจะตรงที่สุด เพราะรูปแบบการปิดตัวเลขต่างกันไปตามธนาคาร
      </p>
    </div>
  );
}

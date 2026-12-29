'use client';

import { useActionState } from 'react';
import { recordManualPayment, type ManualState } from './actions';

type Company = { id: string; name: string; vansale_customer_code: string };
type Account = { id: string; bank: string; masked_account: string; is_dummy: boolean };

export default function ManualForm({ companies, accounts }:
  { companies: Company[]; accounts: Account[] }) {
  const [state, action, pending] = useActionState<ManualState, FormData>(recordManualPayment, null);

  return (
    <details className="card manualbox">
      <summary>บันทึกเงินที่เข้ามานอก Portal</summary>
      <p className="note" style={{ marginTop: 8 }}>
        ใช้เมื่อลูกค้าโทรมาแล้วโอนตรงแบบเดิม ไม่ได้แจ้งผ่าน Portal
        ถ้าไม่บันทึก ระบบจะยังโชว์ว่าบิลนั้นค้างอยู่ และลูกค้าอาจจ่ายซ้ำ
      </p>
      <form action={action} className="mgrid">
        <label>
          บริษัท
          <select name="company_id" required defaultValue="">
            <option value="" disabled>เลือกบริษัท</option>
            {companies.map((c) => (
              <option key={c.id} value={c.id}>{c.name} ({c.vansale_customer_code})</option>
            ))}
          </select>
        </label>
        <label>
          ยอดเงินที่เข้าบัญชี
          <input name="amount" type="number" step="0.01" min="0.01" required placeholder="0.00" />
        </label>
        <label>
          เลขอ้างอิงจากรายการเดินบัญชี
          <input name="trans_ref" required placeholder="คัดลอกจาก statement" />
        </label>
        <label>
          วันเวลาที่เงินเข้า
          <input name="paid_at" type="datetime-local" />
        </label>
        <label>
          เข้าบัญชี
          <select name="bank_account_id" defaultValue="">
            <option value="">ไม่ระบุ</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.bank} {a.masked_account}{a.is_dummy ? ' (ทดสอบ)' : ''}
              </option>
            ))}
          </select>
        </label>
        <label>
          หมายเหตุ
          <input name="note" placeholder="ไม่บังคับ" />
        </label>
        <button type="submit" disabled={pending}>
          {pending ? 'กำลังบันทึก…' : 'บันทึกการรับชำระ'}
        </button>
      </form>
      {state && (
        <div className={state.ok ? 'okbox' : 'warnbox'} style={{ marginTop: 10 }}>
          <b>{state.message}</b>
          {state.detail && <div style={{ marginTop: 4, fontSize: 12.5 }}>{state.detail}</div>}
        </div>
      )}
    </details>
  );
}

'use client';

import { useActionState } from 'react';
import { submitSlip, type SubmitState } from './actions';

export default function SubmitForm({ companies }: { companies: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState<SubmitState, FormData>(submitSlip, null);

  return (
    <div className="card">
      <h2 style={{ marginTop: 0 }}>ส่งสลิปเข้าตรวจ</h2>
      <form action={action} className="row">
        <div className="fld">
          <label>บริษัทที่โอนมา (ไม่บังคับ)</label>
          <select name="company_id" defaultValue="">
            <option value="">ยังไม่ระบุ</option>
            {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        <div className="fld">
          <label>ไฟล์สลิป</label>
          <input type="file" name="slip" accept="image/*,.pdf" required />
        </div>
        <button type="submit" disabled={pending}>{pending ? 'กำลังตรวจ…' : 'ตรวจสลิป'}</button>
      </form>

      {state && (
        <div
          style={{
            marginTop: 12, padding: '10px 13px', borderRadius: 8, fontSize: 13,
            background: state.ok ? '#e6f4ec' : '#fbeae8',
            color: state.ok ? 'var(--ok)' : 'var(--bad)',
          }}
        >
          <b>{state.message}</b>
          {state.amount !== undefined && <> · {state.amount.toLocaleString('th-TH', { minimumFractionDigits: 2 })} บาท</>}
          {state.transRef && <> · {state.transRef}</>}
          {state.detail && <div style={{ marginTop: 4, color: 'var(--dim)' }}>{state.detail}</div>}
        </div>
      )}
    </div>
  );
}

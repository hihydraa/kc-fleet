'use client';

import { useActionState } from 'react';
import { simulateTap } from './actions';

export default function TapSimulator({
  points, tags,
}: {
  points: { code: string; label: string }[];
  tags: { epc: string; tid: string; plate: string; company_name: string }[];
}) {
  const [msg, action, pending] = useActionState(simulateTap, null);
  return (
    <div className="card">
      <h2 style={{ marginTop: 0 }}>จำลองการแตะแท็ก</h2>
      <form action={action} className="row">
        <div className="fld sm">
          <label>หัวจ่าย</label>
          <select name="pump" required defaultValue="">
            <option value="" disabled>เลือก</option>
            {points.map((p) => <option key={p.code} value={p.code}>{p.code} — {p.label}</option>)}
          </select>
        </div>
        <div className="fld">
          <label>แท็ก</label>
          <select name="tag" required defaultValue="">
            <option value="" disabled>เลือกรถ</option>
            {tags.map((t) => (
              <option key={t.epc} value={t.epc}>{t.plate} — {t.company_name} ({t.epc})</option>
            ))}
            <option value="UNKNOWN-TAG-9999">— แท็กที่ระบบไม่รู้จัก —</option>
          </select>
        </div>
        <button type="submit" disabled={pending}>{pending ? 'กำลังส่ง…' : 'แตะ'}</button>
      </form>
      {msg && <p style={{ color: 'var(--warn)', fontSize: 12.5, marginTop: 10 }}>{msg}</p>}
      <p className="note">
        ใช้ทดสอบก่อนมีเครื่องอ่านจริง และใช้ต่อได้ตอนเครื่องอ่านหัวใดหัวหนึ่งเสีย
        พนักงานจะได้ไม่ต้องหยุดงานรอช่าง
      </p>
    </div>
  );
}

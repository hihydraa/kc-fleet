'use client';

import { useActionState, useState } from 'react';
import { createPortalUser, setPortalActive, setPortalPassword } from './actions';

const ROLE_LABEL: Record<string, string> = {
  OWNER: 'เจ้าของ (ดูและแจ้งชำระ)',
  ACCOUNTING: 'บัญชี (ดูและแจ้งชำระ)',
  TRANSPORT: 'หัวหน้าขนส่ง (ดูอย่างเดียว)',
};

export default function Forms({
  companies, users,
}: {
  companies: { id: string; name: string; vansale_customer_code: string }[];
  users: {
    id: string; username: string; display_name: string | null; role: string;
    active: boolean; company_name: string; last_login_at: string | null;
  }[];
}) {
  const [err, action, pending] = useActionState(createPortalUser, null);
  const [pwErr, pwAction, savingPw] = useActionState(setPortalPassword, null);
  const [resetting, setResetting] = useState<string | null>(null);

  return (
    <>
      <div className="card">
        <h2 style={{ marginTop: 0 }}>เพิ่มบัญชีลูกค้า</h2>
        <form action={action} className="row">
          <div className="fld">
            <label>บริษัท</label>
            <select name="company_id" required defaultValue="">
              <option value="" disabled>เลือกบริษัท</option>
              {companies.map((c) => (
                <option key={c.id} value={c.id}>{c.name} ({c.vansale_customer_code})</option>
              ))}
            </select>
          </div>
          <div className="fld sm"><label>ชื่อผู้ใช้</label><input name="username" required autoComplete="off" /></div>
          <div className="fld"><label>ชื่อที่แสดง</label><input name="display_name" autoComplete="off" /></div>
          <div className="fld sm"><label>รหัสผ่าน</label><input name="password" type="password" required autoComplete="new-password" /></div>
          <div className="fld">
            <label>สิทธิ์</label>
            <select name="role" defaultValue="OWNER">
              {Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>
          <button type="submit" disabled={pending}>{pending ? 'กำลังเพิ่ม…' : 'เพิ่ม'}</button>
        </form>
        {err && <p style={{ color: 'var(--bad)', fontSize: 12.5, marginTop: 10 }}>{err}</p>}
        <p className="note">
          ตั้งรหัสผ่านชั่วคราวแล้วแจ้งลูกค้าทางช่องทางที่ปลอดภัย ระบบเก็บเป็น hash อ่านย้อนกลับไม่ได้
        </p>
      </div>

      <div className="card" style={{ padding: 0 }}>
        <table>
          <thead>
            <tr>
              <th>บริษัท</th><th>ชื่อผู้ใช้</th><th>ชื่อที่แสดง</th><th>สิทธิ์</th>
              <th>เข้าล่าสุด</th><th>สถานะ</th><th>รหัสผ่าน</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} style={u.active ? undefined : { opacity: 0.5 }}>
                <td>{u.company_name}</td>
                <td><b>{u.username}</b></td>
                <td>{u.display_name ?? '—'}</td>
                <td>{ROLE_LABEL[u.role] ?? u.role}</td>
                <td>{u.last_login_at ? new Date(u.last_login_at).toLocaleString('th-TH') : 'ยังไม่เคย'}</td>
                <td>
                  <form action={setPortalActive}>
                    <input type="hidden" name="id" value={u.id} />
                    <input type="hidden" name="active" value={u.active ? 'false' : 'true'} />
                    <button type="submit" className="link">{u.active ? 'ปิดใช้งาน' : 'เปิดใช้งาน'}</button>
                  </form>
                </td>
                <td>
                  {resetting === u.id ? (
                    <form action={pwAction} className="row" style={{ gap: 6 }}>
                      <input type="hidden" name="id" value={u.id} />
                      <input name="password" type="password" placeholder="รหัสใหม่" style={{ width: 130 }} required />
                      <button type="submit" disabled={savingPw}>ตั้ง</button>
                      <button type="button" className="link" onClick={() => setResetting(null)}>ยกเลิก</button>
                    </form>
                  ) : (
                    <button type="button" className="link" onClick={() => setResetting(u.id)}>เปลี่ยนรหัส</button>
                  )}
                </td>
              </tr>
            ))}
            {users.length === 0 && <tr><td colSpan={7} className="empty">ยังไม่มีบัญชีลูกค้า</td></tr>}
          </tbody>
        </table>
      </div>
      {pwErr && <p style={{ color: 'var(--bad)', fontSize: 12.5 }}>{pwErr}</p>}
    </>
  );
}

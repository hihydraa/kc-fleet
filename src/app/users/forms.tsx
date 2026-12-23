'use client';

import { useActionState, useState } from 'react';
import { createUser, setPassword, setRole, setActive } from './actions';
import { ROLE_LABEL, type Role } from '@/lib/roles';

type U = {
  id: string; username: string; display_name: string | null; role: Role;
  active: boolean; last_login_at: string | null;
};
const ROLES: Role[] = ['SUPERADMIN', 'ADMIN', 'VIEWER'];

export default function UserForms({ users, meId }: { users: U[]; meId: string }) {
  const [createErr, createAction, creating] = useActionState(createUser, null);
  const [pwErr, pwAction, savingPw] = useActionState(setPassword, null);
  const [resetting, setResetting] = useState<string | null>(null);

  return (
    <>
      <div className="card">
        <h2 style={{ marginTop: 0 }}>เพิ่มผู้ใช้</h2>
        <form action={createAction} className="row">
          <div className="fld sm"><label>ชื่อผู้ใช้</label>
            <input name="username" required autoComplete="off" /></div>
          <div className="fld"><label>ชื่อที่แสดง</label>
            <input name="display_name" autoComplete="off" /></div>
          <div className="fld sm"><label>รหัสผ่าน</label>
            <input name="password" type="password" required autoComplete="new-password" /></div>
          <div className="fld"><label>สิทธิ์</label>
            <select name="role" defaultValue="VIEWER">
              {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
            </select></div>
          <button type="submit" disabled={creating}>{creating ? 'กำลังเพิ่ม…' : 'เพิ่ม'}</button>
        </form>
        {createErr && <p style={{ color: 'var(--bad)', fontSize: 12.5, marginTop: 10 }}>{createErr}</p>}
        <p className="note">รหัสผ่านถูกแปลงเป็น hash ก่อนเก็บ ไม่มีใครอ่านย้อนกลับได้ รวมถึงผู้ดูแลเอง</p>
      </div>

      <div className="card" style={{ padding: 0 }}>
        <table>
          <thead>
            <tr>
              <th>ชื่อผู้ใช้</th><th>ชื่อที่แสดง</th><th>สิทธิ์</th>
              <th>เข้าล่าสุด</th><th>สถานะ</th><th>รหัสผ่าน</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} style={u.active ? undefined : { opacity: 0.5 }}>
                <td><b>{u.username}</b>{u.id === meId && <span className="tag" style={{ marginLeft: 6 }}>คุณ</span>}</td>
                <td>{u.display_name ?? '—'}</td>
                <td>
                  <form action={setRole} className="row" style={{ gap: 6 }}>
                    <input type="hidden" name="id" value={u.id} />
                    <select name="role" defaultValue={u.role} style={{ width: 150 }}>
                      {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                    </select>
                    <button type="submit" className="link">บันทึก</button>
                  </form>
                </td>
                <td>{u.last_login_at ? new Date(u.last_login_at).toLocaleString('th-TH') : 'ยังไม่เคย'}</td>
                <td>
                  <form action={setActive}>
                    <input type="hidden" name="id" value={u.id} />
                    <input type="hidden" name="active" value={u.active ? 'false' : 'true'} />
                    <button type="submit" className="link" disabled={u.id === meId}>
                      {u.active ? 'ปิดใช้งาน' : 'เปิดใช้งาน'}
                    </button>
                  </form>
                </td>
                <td>
                  {resetting === u.id ? (
                    <form action={pwAction} className="row" style={{ gap: 6 }}>
                      <input type="hidden" name="id" value={u.id} />
                      <input name="password" type="password" placeholder="รหัสใหม่"
                             style={{ width: 130 }} required autoComplete="new-password" />
                      <button type="submit" disabled={savingPw}>ตั้ง</button>
                      <button type="button" className="link" onClick={() => setResetting(null)}>ยกเลิก</button>
                    </form>
                  ) : (
                    <button type="button" className="link" onClick={() => setResetting(u.id)}>เปลี่ยนรหัส</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pwErr && <p style={{ color: 'var(--bad)', fontSize: 12.5 }}>{pwErr}</p>}
      <p className="note">การเปลี่ยนรหัสผ่านหรือปิดใช้งานจะตัดเซสชันที่เปิดค้างของบัญชีนั้นทันที</p>
    </>
  );
}

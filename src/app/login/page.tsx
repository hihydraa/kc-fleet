'use client';

import { useActionState } from 'react';
import { login } from './actions';

export default function Login() {
  const [error, action, pending] = useActionState(login, null);

  return (
    <main style={{ maxWidth: 380, margin: '14vh auto', padding: '0 24px' }}>
      <h1 style={{ marginBottom: 2 }}>KC Fleet</h1>
      <p className="lede" style={{ marginBottom: 22 }}>
        <b>สำหรับพนักงาน KCP</b> · ฐานข้อมูลหลัก
      </p>

      <form action={action} className="card">
        <div style={{ marginBottom: 12 }}>
          <label>ชื่อผู้ใช้</label>
          <input name="username" autoComplete="username" autoFocus required />
        </div>
        <div style={{ marginBottom: 16 }}>
          <label>รหัสผ่าน</label>
          <input name="password" type="password" autoComplete="current-password" required />
        </div>
        {error && (
          <p style={{ color: 'var(--bad)', fontSize: 12.5, marginBottom: 12 }}>{error}</p>
        )}
        <button type="submit" disabled={pending} style={{ width: '100%' }}>
          {pending ? 'กำลังเข้าสู่ระบบ…' : 'เข้าสู่ระบบ'}
        </button>
      </form>
      <p className="note" style={{ textAlign: 'center' }}>
        เป็นลูกค้าของ KCP ใช่ไหม เข้าที่ <a href="/portal/login">หน้าสำหรับลูกค้า</a>
      </p>
    </main>
  );
}

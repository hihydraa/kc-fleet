'use client';

import { useActionState } from 'react';
import { login } from '../actions';

export default function PortalLogin() {
  const [error, action, pending] = useActionState(login, null);
  return (
    <main style={{ maxWidth: 380, margin: '13vh auto', padding: '0 24px' }}>
      <h1 style={{ marginBottom: 2 }}>KC Fleet</h1>
      <p className="lede" style={{ marginBottom: 22 }}>สำหรับลูกค้า · เข้าสู่ระบบ</p>
      <form action={action} className="card">
        <div style={{ marginBottom: 12 }}>
          <label>ชื่อผู้ใช้</label>
          <input name="username" autoComplete="username" autoFocus required />
        </div>
        <div style={{ marginBottom: 16 }}>
          <label>รหัสผ่าน</label>
          <input name="password" type="password" autoComplete="current-password" required />
        </div>
        {error && <p style={{ color: 'var(--bad)', fontSize: 12.5, marginBottom: 12 }}>{error}</p>}
        <button type="submit" disabled={pending} style={{ width: '100%' }}>
          {pending ? 'กำลังเข้าสู่ระบบ…' : 'เข้าสู่ระบบ'}
        </button>
      </form>
      <p className="note" style={{ textAlign: 'center' }}>
        ยังไม่มีบัญชี ติดต่อฝ่ายบัญชีของ KCP เพื่อขอชื่อผู้ใช้
      </p>
    </main>
  );
}

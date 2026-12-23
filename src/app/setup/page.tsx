'use client';

import { useState } from 'react';

type Result = {
  ok: boolean;
  error?: string;
  account?: string | null;
  steps?: { file: string; ok: boolean; error?: string }[];
  counts?: { companies: string; vehicles: string; users: string } | null;
};

export default function Setup() {
  const [key, setKey] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [seed, setSeed] = useState(true);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<Result | null>(null);

  async function run() {
    setBusy(true);
    setRes(null);
    try {
      const r = await fetch('/api/setup', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-fleet-key': key },
        body: JSON.stringify({ seed, username, password }),
      });
      setRes((await r.json()) as Result);
      if (r.ok) setPassword('');
    } catch (err) {
      setRes({ ok: false, error: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <main style={{ maxWidth: 560, margin: '7vh auto', padding: '0 24px 60px' }}>
      <h1>ติดตั้งระบบ</h1>
      <p className="lede">
        สร้างตารางทั้งหมดและผู้ดูแลคนแรก กดซ้ำได้ไม่เสียหาย ตารางที่มีอยู่แล้วจะถูกข้าม
        ส่วนผู้ดูแลจะสร้างได้ครั้งเดียวเท่านั้น หลังจากนั้นต้องเพิ่มผู้ใช้จากในระบบ
      </p>

      <div className="card">
        <div style={{ marginBottom: 14 }}>
          <label>FLEET_API_KEY</label>
          <input type="password" value={key} onChange={(e) => setKey(e.target.value)}
                 placeholder="คีย์ที่ตั้งไว้ใน Environment Variables" autoComplete="off" />
        </div>
        <div className="row" style={{ marginBottom: 14 }}>
          <div className="fld">
            <label>ชื่อผู้ใช้ของผู้ดูแลคนแรก</label>
            <input value={username} onChange={(e) => setUsername(e.target.value)}
                   placeholder="kcfleet" autoComplete="off" />
          </div>
          <div className="fld">
            <label>รหัสผ่าน (อย่างน้อย 8 ตัว)</label>
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)}
                   autoComplete="new-password" />
          </div>
        </div>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
          <input type="checkbox" checked={seed} onChange={(e) => setSeed(e.target.checked)}
                 style={{ width: 'auto' }} />
          <span style={{ fontSize: 13 }}>ใส่ข้อมูลตัวอย่างด้วย (5 บริษัท 100 คัน)</span>
        </label>
        <button onClick={run} disabled={busy || key.length === 0}>
          {busy ? 'กำลังติดตั้ง…' : 'ติดตั้ง'}
        </button>
      </div>

      {res && (
        <div className="card">
          <h2 style={{ marginTop: 0 }}>{res.ok ? 'ติดตั้งสำเร็จ' : 'ติดตั้งไม่สำเร็จ'}</h2>
          {res.error && <p style={{ color: 'var(--bad)', fontSize: 13 }}>{res.error}</p>}
          {res.steps?.map((s) => (
            <div key={s.file} style={{ fontSize: 13, padding: '3px 0' }}>
              {s.ok ? '✓' : '✗'} {s.file} {s.error ? '— ' + s.error : ''}
            </div>
          ))}
          {res.account && (
            <p style={{ fontSize: 13, marginTop: 8 }}>✓ สร้างผู้ดูแลสูงสุด <b>{res.account}</b> แล้ว</p>
          )}
          {res.counts && (
            <p className="note">
              ตอนนี้มี {res.counts.companies} บริษัท · {res.counts.vehicles} คัน · {res.counts.users} ผู้ใช้
            </p>
          )}
          {res.ok && <p style={{ marginTop: 12 }}><a href="/login">ไปหน้าเข้าสู่ระบบ →</a></p>}
        </div>
      )}
    </main>
  );
}

'use client';

import { useState } from 'react';

type Result = {
  ok: boolean;
  error?: string;
  account?: string | null;
  steps?: { file: string; ok: boolean; error?: string }[];
  counts?: { companies: string; vehicles: string; users: string } | null;
};

export default function SetupForm({ hasUser }: { hasUser: boolean }) {
  const [key, setKey] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  // Once an account exists this page can no longer mint one, so it stops
  // asking. Showing fields that will always be refused is just a trap.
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
        body: JSON.stringify(hasUser ? { seed } : { seed, username, password }),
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
      <h1>{hasUser ? 'อัปเดตฐานข้อมูล' : 'ติดตั้งระบบ'}</h1>
      <p className="lede">
        {hasUser ? (
          <>
            สร้างตารางที่เพิ่มเข้ามาใหม่ กดซ้ำได้ไม่เสียหาย ตารางที่มีอยู่แล้วจะถูกข้าม
            ใช้หน้านี้ทุกครั้งหลังอัปเดตโค้ดที่มีตารางใหม่
          </>
        ) : (
          <>สร้างตารางทั้งหมดและผู้ดูแลคนแรก กดซ้ำได้ไม่เสียหาย ตารางที่มีอยู่แล้วจะถูกข้าม</>
        )}
      </p>

      {hasUser && (
        <div className="warnbox">
          มีผู้ใช้ในระบบแล้ว หน้านี้จึงสร้างผู้ดูแลไม่ได้อีก —
          ถ้าต้องการเพิ่มผู้ใช้ ให้<a href="/login">เข้าสู่ระบบ</a>แล้วไปที่เมนู <b>ผู้ใช้งาน</b>
        </div>
      )}

      <div className="card">
        <div style={{ marginBottom: 14 }}>
          <label>FLEET_API_KEY</label>
          <input type="password" value={key} onChange={(e) => setKey(e.target.value)}
                 placeholder="คีย์ที่ตั้งไว้ใน Environment Variables" autoComplete="off" />
        </div>
        {!hasUser && (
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
        )}
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
          <input type="checkbox" checked={seed} onChange={(e) => setSeed(e.target.checked)}
                 style={{ width: 'auto' }} />
          <span style={{ fontSize: 13 }}>
            ใส่ข้อมูลตัวอย่างด้วย (5 บริษัท 100 คัน){hasUser && ' — ข้ามได้ถ้าใส่ไปแล้ว'}
          </span>
        </label>
        <button onClick={run} disabled={busy || key.length === 0}>
          {busy ? 'กำลังทำงาน…' : hasUser ? 'อัปเดตฐานข้อมูล' : 'ติดตั้ง'}
        </button>
      </div>

      {res && (
        <div className="card">
          <h2 style={{ marginTop: 0 }}>{res.ok ? 'สำเร็จ' : 'ไม่สำเร็จ'}</h2>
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
          {res.ok && (
            <p style={{ marginTop: 12 }}>
              <a href={hasUser ? '/' : '/login'}>{hasUser ? 'กลับไปหน้าระบบ →' : 'ไปหน้าเข้าสู่ระบบ →'}</a>
            </p>
          )}
        </div>
      )}
    </main>
  );
}

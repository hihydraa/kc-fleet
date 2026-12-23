'use client';

import { useState } from 'react';

type Result = {
  ok: boolean;
  error?: string;
  steps?: { file: string; ok: boolean; error?: string }[];
  counts?: { companies: string; vehicles: string } | null;
};

export default function Setup() {
  const [key, setKey] = useState('');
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
        body: JSON.stringify({ seed }),
      });
      setRes((await r.json()) as Result);
    } catch (err) {
      setRes({ ok: false, error: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <main style={{ maxWidth: 560, margin: '60px auto', padding: '0 24px' }}>
      <h1>ติดตั้งฐานข้อมูล</h1>
      <p className="lede">
        กดครั้งเดียวเพื่อสร้างตารางทั้งหมด กดซ้ำได้ไม่เสียหาย ตารางที่มีอยู่แล้วจะถูกข้าม
      </p>

      <div className="card">
        <div style={{ marginBottom: 12 }}>
          <label>FLEET_API_KEY</label>
          <input
            type="password"
            value={key}
            onChange={(e) => setKey(e.target.value)}
            placeholder="คีย์ที่ตั้งไว้ใน Environment Variables"
            autoComplete="off"
          />
        </div>
        <label className="chk" style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
          <input
            type="checkbox"
            checked={seed}
            onChange={(e) => setSeed(e.target.checked)}
            style={{ width: 'auto' }}
          />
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
          {res.counts && (
            <p className="note">
              ตอนนี้มี {res.counts.companies} บริษัท และ {res.counts.vehicles} คัน
            </p>
          )}
          {res.ok && (
            <p style={{ marginTop: 12 }}>
              <a href="/">ไปหน้าภาพรวม →</a>
            </p>
          )}
        </div>
      )}
    </main>
  );
}

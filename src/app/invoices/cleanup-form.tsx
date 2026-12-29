'use client';

import { useActionState, useState } from 'react';
import { removeBranch } from './actions';
import type { ImportedBranch } from '@/lib/invoice-cleanup';

export default function CleanupForm({ branches }: { branches: ImportedBranch[] }) {
  const [msg, action, pending] = useActionState(removeBranch, null);
  const [picked, setPicked] = useState('');
  const chosen = branches.find((b) => b.branch === picked);
  const ok = msg?.startsWith('OK:');

  if (branches.length === 0) return null;

  return (
    <div className="card">
      <h2 style={{ marginTop: 0 }}>ลบบิลที่นำเข้ามาทดสอบ</h2>
      <p className="muted" style={{ marginTop: 0 }}>
        ใช้ตอนที่ลองดึงข้อมูลจากสาขาที่ไม่ใช่ของ Fleet แล้วอยากเอาออก
        บิลที่มีการตัดชำระผูกอยู่จะไม่ถูกลบ เพราะมันเป็นส่วนหนึ่งของหลักฐานการรับเงินไปแล้ว
      </p>

      <table className="ptable" style={{ marginBottom: 14 }}>
        <thead>
          <tr>
            <th>สาขา</th><th style={{ textAlign: 'right' }}>บิล</th>
            <th style={{ textAlign: 'right' }}>ยอดค้าง</th>
            <th style={{ textAlign: 'right' }}>ลบไม่ได้</th>
            <th style={{ textAlign: 'right' }}>ไม่ใช่ลูกค้า Fleet</th>
            <th>นำเข้าล่าสุด</th>
          </tr>
        </thead>
        <tbody>
          {branches.map((b) => (
            <tr key={b.branch} style={picked === b.branch ? { background: 'var(--hover, #f1f5f9)' } : undefined}>
              <td data-label="สาขา"><b>{b.branch}</b></td>
              <td data-label="บิล" style={{ textAlign: 'right' }}>{b.bills}</td>
              <td data-label="ยอดค้าง" style={{ textAlign: 'right' }}>{b.outstanding}</td>
              <td data-label="ลบไม่ได้" style={{ textAlign: 'right' }}>{b.allocated || '—'}</td>
              <td data-label="ไม่ใช่ลูกค้า Fleet" style={{ textAlign: 'right' }}>{b.unknown_codes || '—'}</td>
              <td data-label="นำเข้าล่าสุด">{b.newest ?? '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <form action={action}>
        <div className="mgrid">
          <label>
            <span>สาขาที่จะลบ</span>
            <select name="branch" value={picked} onChange={(e) => setPicked(e.target.value)}>
              <option value="">— เลือก —</option>
              {branches.map((b) => (
                <option key={b.branch} value={b.branch}>
                  {b.branch} ({b.bills} บิล)
                </option>
              ))}
            </select>
          </label>
          <label>
            {/* หนึ่ง span เพราะ label เป็น flex column — ถ้าแยกเป็นหลายก้อน
                ข้อความจะตกบรรทัดละคำ */}
            <span>พิมพ์ <b>{picked || 'รหัสสาขา'}</b> เพื่อยืนยัน</span>
            <input name="confirm" autoComplete="off" placeholder={picked || ''} />
          </label>
        </div>

        {chosen && (
          <p style={{ fontSize: 12.5, marginTop: 8 }}>
            จะลบ <b>{chosen.bills - chosen.allocated}</b> ใบ
            {chosen.allocated > 0 && <> และเก็บ <b>{chosen.allocated}</b> ใบที่มีการตัดชำระผูกอยู่</>}
            {' '}— ย้อนกลับไม่ได้ ถ้าต้องการคืน ให้ดึงจาก Vansale ใหม่
          </p>
        )}

        <div style={{ marginTop: 10 }}>
          <button type="submit" className="danger" disabled={pending || !picked}>
            {pending ? 'กำลังลบ…' : 'ลบบิลของสาขานี้'}
          </button>
        </div>
      </form>

      {msg && (
        <p style={{ fontSize: 12.5, marginTop: 10, color: ok ? 'var(--ok)' : 'var(--bad)' }}>
          {ok ? msg.slice(3) : msg}
        </p>
      )}
    </div>
  );
}

import Nav from '@/components/Nav';
import SchemaBanner from '@/components/SchemaBanner';
import { requireUser, canEdit } from '@/lib/auth';
import { q } from '@/lib/db';
import { money, freshness, STATUS_LABEL, type CreditStatus } from '@/lib/credit';
import { importSnapshots } from './actions';

export const dynamic = 'force-dynamic';

type Row = {
  company_id: string; vansale_customer_code: string; name: string;
  credit_limit: string; credit_remaining: string; provisional_outstanding: string;
  available: string; overdue_amount: string; overdue_days: number;
  credit_status: CreditStatus; captured_at: string | null;
};
type Log = { id: string; action: string; after: Record<string, unknown> | null; at: string };

export default async function Credit() {
  const me = await requireUser();
  const editable = canEdit(me);
  const [rows, logs] = await Promise.all([
    q<Row>(`select * from company_credit where active order by name`),
    q<Log>(`select id, action, after, at from audit_log
            where entity = 'credit_snapshot' order by at desc limit 8`),
  ]);

  return (
    <div className="shell">
      <Nav active="/credit" user={me} />
      <main>
        <SchemaBanner />
        <h1>ซิงก์วงเงินจาก Vansale</h1>
        <p className="lede">
          วงเงินและยอดหนี้ตัวจริงอยู่ใน Vansale ที่นี่เก็บแค่สำเนาพร้อมเวลาที่ดึงมา
          เพื่อให้จอหน้าลานตอบได้ทันทีโดยไม่ต้องรอ Vansale ทุกครั้ง — และเพื่อให้รู้เสมอว่าตัวเลขเก่าแค่ไหน
        </p>

        {editable && (<div className="card">
          <h2 style={{ marginTop: 0 }}>นำเข้าจากปุ่ม &ldquo;ส่งออกเครดิตคงเหลือ&rdquo;</h2>
          <form action={importSnapshots}>
            <label>
              วางข้อมูลทั้งตารางรวมหัวตาราง (คัดลอกจาก Excel วางได้เลย รองรับทั้งคั่นด้วยจุลภาคและแท็บ)
            </label>
            <textarea
              name="csv"
              placeholder={'รหัสลูกค้า\tวงเงินเครดิต\tวงเงินเครดิตคงเหลือ\tยอดเกินกำหนด\tเกินกำหนด (วัน)\nST51132\t51510\t32890.40\t0\t0'}
            />
            <div style={{ marginTop: 10 }}><button type="submit">นำเข้า</button></div>
          </form>
          <p className="note">
            ระบบจับคอลัมน์จากชื่อหัวตาราง ต้องมีอย่างน้อย <b>รหัสลูกค้า</b> และ <b>วงเงินเครดิตคงเหลือ</b>
            ถ้ารหัสลูกค้าไม่ตรงกับที่ตั้งไว้ในหน้าบริษัท แถวนั้นจะไม่ถูกนำเข้าและจะถูกบันทึกไว้ในประวัติด้านล่าง
            ขั้นต่อไปคือให้ worker ดึงอัตโนมัติแทนการวางมือ แต่การวางมือใช้ได้ตั้งแต่วันนี้
          </p>
        </div>)}

        <h2>สำเนาล่าสุด</h2>
        <div className="card" style={{ padding: 0 }}>
          <table>
            <thead>
              <tr>
                <th>บริษัท</th><th>รหัส</th><th className="num">วงเงิน</th>
                <th className="num">คงเหลือใน Vansale</th><th className="num">วงเงินชั่วคราว</th>
                <th className="num">ใช้ได้จริง</th><th>สถานะ</th><th>ดึงเมื่อ</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const f = freshness(r.captured_at);
                return (
                  <tr key={r.company_id}>
                    <td>{r.name}</td>
                    <td><span className="tag">{r.vansale_customer_code}</span></td>
                    <td className="num">{money(r.credit_limit)}</td>
                    <td className="num">{money(r.credit_remaining)}</td>
                    <td className="num">
                      {Number(r.provisional_outstanding) > 0 ? '+' + money(r.provisional_outstanding) : '—'}
                    </td>
                    <td className="num"><b>{money(r.available)}</b></td>
                    <td><span className={'pill ' + r.credit_status}><i />{STATUS_LABEL[r.credit_status]}</span></td>
                    <td className={f.stale ? 'stale' : undefined}>{f.text}</td>
                  </tr>
                );
              })}
              {rows.length === 0 && <tr><td colSpan={8} className="empty">ยังไม่มีข้อมูล</td></tr>}
            </tbody>
          </table>
        </div>

        <h2>ประวัติการนำเข้า</h2>
        <div className="card" style={{ padding: 0 }}>
          <table>
            <thead><tr><th>เมื่อ</th><th>ผล</th><th>รหัสที่ไม่รู้จัก</th></tr></thead>
            <tbody>
              {logs.map((l) => {
                const a = (l.after ?? {}) as { rows?: number; imported?: number; unknownCodes?: string[]; header?: string[] };
                return (
                  <tr key={l.id}>
                    <td>{new Date(l.at).toLocaleString('th-TH')}</td>
                    <td>
                      {l.action === 'import_failed'
                        ? <span style={{ color: 'var(--bad)' }}>อ่านหัวตารางไม่ออก</span>
                        : 'นำเข้า ' + (a.imported ?? 0) + ' จาก ' + (a.rows ?? 0) + ' แถว'}
                    </td>
                    <td>
                      {a.unknownCodes && a.unknownCodes.length > 0
                        ? a.unknownCodes.map((c) => <span key={c} className="tag" style={{ marginRight: 4 }}>{c}</span>)
                        : '—'}
                    </td>
                  </tr>
                );
              })}
              {logs.length === 0 && <tr><td colSpan={3} className="empty">ยังไม่เคยนำเข้า</td></tr>}
            </tbody>
          </table>
        </div>
      </main>
    </div>
  );
}

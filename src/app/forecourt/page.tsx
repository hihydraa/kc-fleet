import Practice from '../practice';
import Nav from '@/components/Nav';
import SchemaBanner from '@/components/SchemaBanner';
import { q } from '@/lib/db';
import { requireUser, canEdit } from '@/lib/auth';
import { money, STATUS_LABEL, type CreditStatus } from '@/lib/credit';
import PumpCard from './pump-card';
import TapSimulator from './tap-simulator';
import Kiosk from './kiosk';

export const dynamic = 'force-dynamic';

export type Session = {
  id: string; pump_code: string; status: string; plate: string | null;
  company_name: string | null; vansale_customer_code: string | null;
  tag_code: string | null; credit_status_at_read: string | null;
  available_at_read: string | null; captured_at_read: string | null;
  credit_limit: string | null;
  override: boolean; override_reason: string | null; staff: string | null;
  started_at: string;
};
type Point = { id: string; code: string; label: string; island: string | null };

export default async function Forecourt(
  { searchParams }: { searchParams: Promise<{ practice?: string; kiosk?: string }> }
) {
  const me = await requireUser();
  const editable = canEdit(me);
  const sp = await searchParams;

  // Full-screen mode for the tablet at the pumps. No sidebar: nobody standing
  // beside a tanker needs the Express worklist, and it was taking a fifth of
  // the screen away from the number plate.
  if (sp.kiosk === '1') {
    const [points, live] = await Promise.all([
      q<Point>(`select id, code, label, island from pump_points where active order by code`),
      q<Session>(
        `select * from pump_session_view where status in ('READING','FILLING')
         order by started_at`
      ),
    ]);
    return <Kiosk points={points} live={live} editable={editable} />;
  }

  if (sp.practice === '1') {
    return <div className="shell"><Nav active="/forecourt" user={me} /><main>
        <SchemaBanner /><Practice forecourt={true} /></main></div>;
  }

  const [points, live, tags, recent] = await Promise.all([
    q<Point>(`select id, code, label, island from pump_points where active order by code`),
    q<Session>(
      `select * from pump_session_view where status in ('READING','FILLING') order by started_at desc`
    ),
    q<{ epc: string; tid: string; plate: string; company_name: string }>(
      `select epc, tid, plate, company_name from tag_lookup order by company_name, plate limit 200`
    ),
    q<Session & { litres: string | null; amount: string | null; finished_at: string | null }>(
      `select * from pump_session_view where status in ('DONE','ABANDONED')
       order by started_at desc limit 12`
    ),
  ]);

  const byPump = new Map(live.map((s) => [s.pump_code, s]));

  return (
    <div className="shell">
      <Nav active="/forecourt" user={me} />
      <main>
        <h1>จอหน้าลาน</h1>
        <p className="row" style={{ gap: 14, flexWrap: 'wrap' }}>
          <a href="/forecourt?kiosk=1"><b>เปิดโหมดเต็มจอสำหรับแท็บเล็ตหน้าลาน →</b></a>
          <a href="/forecourt?practice=1">ทดลองด้วยข้อมูลจำลอง · ไม่บันทึกยอดจริง</a>
        </p>
        <p className="lede">
          รถแตะแท็ก จอขึ้นทะเบียน บริษัท และสถานะวงเงิน
          <b> ระบบไม่หยุดหัวจ่ายเอง พนักงานเป็นคนตัดสินใจ</b> แต่ถ้าเติมทั้งที่ขึ้นแดง ต้องระบุเหตุผลและชื่อผู้อนุมัติ
        </p>

        <div className="pumps">
          {points.map((p) => (
            <PumpCard key={p.id} point={p} session={byPump.get(p.code) ?? null} editable={editable} />
          ))}
          {points.length === 0 && (
            <div className="card"><p className="empty" style={{ padding: 0 }}>
              ยังไม่มีหัวจ่าย — รัน <code>db/010_seed_pumps.sql</code> หรือกดติดตั้งที่หน้า /setup อีกครั้ง
            </p></div>
          )}
        </div>

        {editable && <TapSimulator points={points} tags={tags} />}

        <h2>รายการล่าสุด</h2>
        <div className="card" style={{ padding: 0 }}>
          <table>
            <thead>
              <tr>
                <th>เวลา</th><th>หัวจ่าย</th><th>ทะเบียน</th><th>บริษัท</th>
                <th>สถานะตอนแตะ</th><th className="num">ลิตร</th><th className="num">ยอด</th>
                <th>ผล</th><th>พนักงาน</th>
              </tr>
            </thead>
            <tbody>
              {recent.map((r) => (
                <tr key={r.id}>
                  <td>{new Date(r.started_at).toLocaleString('th-TH')}</td>
                  <td><b>{r.pump_code}</b></td>
                  <td>{r.plate ?? <span style={{ color: 'var(--warn)' }}>ไม่รู้จักแท็ก</span>}</td>
                  <td>{r.company_name ?? '—'}</td>
                  <td>
                    <span className={'pill ' + (r.credit_status_at_read ?? 'UNKNOWN')}>
                      <i />{STATUS_LABEL[(r.credit_status_at_read ?? 'UNKNOWN') as CreditStatus]
                            ?? r.credit_status_at_read}
                    </span>
                    {r.override && (
                      <div style={{ fontSize: 11, color: 'var(--bad)', marginTop: 3 }}>
                        เติมทั้งที่แดง — {r.override_reason}
                      </div>
                    )}
                  </td>
                  <td className="num">{r.litres ? Number(r.litres).toLocaleString('th-TH') : '—'}</td>
                  <td className="num">{r.amount ? money(r.amount) : '—'}</td>
                  <td>{r.status === 'DONE' ? 'เติมแล้ว' : 'ยกเลิก'}</td>
                  <td style={{ fontSize: 12 }}>{r.staff ?? '—'}</td>
                </tr>
              ))}
              {recent.length === 0 && <tr><td colSpan={9} className="empty">ยังไม่มีรายการ</td></tr>}
            </tbody>
          </table>
        </div>

        <div className="card">
          <h2 style={{ marginTop: 0 }}>ต่อเครื่องอ่านจริงยังไง</h2>
          <p className="note" style={{ marginTop: 0 }}>
            ให้เครื่องอ่านยิงมาที่ <code>POST /api/forecourt/read</code>{' '}
            พร้อม header <code>x-fleet-key</code>{' '}
            และ body <code>{'{ "pump": "A2", "tag": "E28011606..." }'}</code> เท่านั้น
            เครื่องอ่านไม่ต้องรู้เรื่องวงเงินเลย ส่งแค่ว่าตัวเองอยู่หัวไหนและอ่านอะไรได้
            การตัดสินใจทั้งหมดอยู่ฝั่งนี้ วันหลังเปลี่ยนกติกาเครดิตจึงไม่ต้องไปยุ่งกับเครื่องอ่าน
            และแท็กเดิมที่แตะค้างอยู่ภายในหนึ่งนาทีนับเป็นการมาครั้งเดียว ไม่ใช่หลายครั้ง
          </p>
        </div>
      </main>
    </div>
  );
}

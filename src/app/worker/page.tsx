import Nav from '@/components/Nav';
import SchemaBanner from '@/components/SchemaBanner';
import { requireUser } from '@/lib/auth';
import { q } from '@/lib/db';
import { workerSettings, settingRow } from '@/lib/settings';
import { queueCounts } from '@/lib/jobs';
import { setMode, setEnabled, clearJob } from './actions';

export const dynamic = 'force-dynamic';

const money = (n: unknown) =>
  n == null ? '—' : Number(n).toLocaleString('th-TH', { minimumFractionDigits: 2 });

export default async function WorkerPage() {
  const me = await requireUser();
  const boss = me.role === 'SUPERADMIN';

  const [s, modeRow, counts, needs, shadow, runs] = await Promise.all([
    workerSettings(),
    settingRow('worker_mode'),
    queueCounts(),
    q<{ id: string; kind: string; status: string; error: string | null; created_at: string;
        company_name: string | null; amount: string | null }>(
      `select j.id::text, j.kind::text, j.status::text, j.error, j.created_at::text,
              c.name as company_name, d.amount::text
         from vansale_jobs j
         left join allocation_drafts d on d.id = j.draft_id
         left join fleet_companies c on c.id = d.company_id
        where j.status in ('NEEDS_CHECK','FAILED')
        order by j.created_at desc limit 20`),
    q<{ job_id: string; company_name: string; draft_amount: string; bot_amount: string | null;
        human_receipt_no: string | null; keyed_by: string | null; amount_agrees: boolean | null;
        created_at: string }>(
      `select job_id::text, company_name, draft_amount::text, bot_amount,
              human_receipt_no, keyed_by, amount_agrees, created_at::text
         from shadow_compare limit 20`),
    q<{ worker: string; kind: string | null; ok: boolean | null; note: string | null;
        started_at: string; detail: unknown }>(
      `select worker, kind::text, ok, note, started_at::text, detail
         from worker_runs order by started_at desc limit 12`),
  ]);

  const n = (kind: string, status: string) =>
    counts.find((c) => c.kind === kind && c.status === status)?.n ?? 0;
  const lastSeen = runs[0]?.started_at ? new Date(runs[0].started_at) : null;
  const silentFor = lastSeen ? Math.round((Date.now() - lastSeen.getTime()) / 60000) : null;
  const agreed = shadow.filter((r) => r.human_receipt_no && r.amount_agrees).length;
  const judged = shadow.filter((r) => r.human_receipt_no).length;

  return (
    <div className="shell">
      <Nav active="/worker" user={me} />
      <main>
        <SchemaBanner />
        <h1>บอท Vansale</h1>
        <p className="lede">
          ตัวดึงบิลและวงเงินเข้ามา และคีย์ใบรับชำระกลับออกไป รันบนเครื่องแยกต่างหาก
          ไม่ได้รันบน Vercel
        </p>

        <div className={'statebar ' + (!s.enabled ? 'off' : s.mode === 'LIVE' ? 'live' : 'shadow')}>
          <div>
            <b>{!s.enabled ? 'ปิดอยู่' : s.mode === 'LIVE' ? 'LIVE — เขียนลง Vansale จริง' : 'SHADOW — ยังไม่เขียนอะไรลง Vansale'}</b>
            <span>
              {s.mode === 'SHADOW'
                ? 'บอททำทุกขั้นตอนยกเว้นกดบันทึก แล้วรายงานว่าจะคีย์อะไร'
                : 'บอทกดบันทึกเอง และต้องอ่านย้อนกลับยืนยันก่อนกลบวงเงินชั่วคราว'}
              {modeRow && <> · ตั้งค่าล่าสุดโดย {modeRow.updated_by ?? '—'}</>}
            </span>
          </div>
          {boss && (
            <div className="acts">
              <form action={setEnabled}>
                <input type="hidden" name="enabled" value={s.enabled ? 'off' : 'on'} />
                <button type="submit" className={s.enabled ? 'danger' : ''}>
                  {s.enabled ? 'หยุดบอททันที' : 'เปิดบอท'}
                </button>
              </form>
              <form action={setMode}>
                <input type="hidden" name="mode" value={s.mode === 'LIVE' ? 'SHADOW' : 'LIVE'} />
                <button type="submit">
                  {s.mode === 'LIVE' ? 'กลับไป SHADOW' : 'เปลี่ยนเป็น LIVE'}
                </button>
              </form>
            </div>
          )}
        </div>

        {s.mode === 'LIVE' && (
          <div className="warnbox">
            โหมด LIVE บอทกำลังเขียนใบรับชำระลง Vansale จริง
            ถ้าเห็นอะไรผิดปกติ กดหยุดบอทได้ทันทีโดยไม่ต้อง deploy
          </div>
        )}

        <div className="cards4">
          <div className="card stat">
            <span>รอคีย์ใบรับชำระ</span><b>{n('KEY_RECEIPT','QUEUED') + n('KEY_RECEIPT','CLAIMED')}</b>
            <em>คีย์แล้ว {n('KEY_RECEIPT','DONE')} งาน</em>
          </div>
          <div className={'card stat' + (needs.length ? ' bad' : '')}>
            <span>ต้องให้คนเข้าไปดู</span><b>{needs.length}</b>
            <em>{needs.length ? 'ค้างอยู่' : 'ไม่มี'}</em>
          </div>
          <div className="card stat">
            <span>SHADOW ตรงกับคน</span>
            <b>{judged ? agreed + '/' + judged : '—'}</b>
            <em>{judged ? 'ยอดที่บัญชีคีย์จริง' : 'ยังไม่มีงานให้เทียบ'}</em>
          </div>
          <div className={'card stat' + (silentFor !== null && silentFor > 90 ? ' bad' : '')}>
            <span>บอทติดต่อมาล่าสุด</span>
            <b>{silentFor === null ? 'ยังไม่เคย' : silentFor < 1 ? 'เมื่อครู่' : silentFor + ' นาที'}</b>
            <em>{silentFor !== null && silentFor > 90 ? 'เงียบนานผิดปกติ' : 'ปกติ'}</em>
          </div>
        </div>

        {needs.length > 0 && (
          <>
            <h2>ต้องเข้าไปดูใน Vansale</h2>
            <p className="note">
              งานพวกนี้ระบบ <b>ไม่</b> ลองใหม่ให้เอง เพราะไม่มีทางรู้จากฝั่งนี้ว่าใบรับชำระ
              ถูกบันทึกไปแล้วหรือยัง ลองใหม่เองคือวิธีที่เงินก้อนเดียวกลายเป็นใบรับชำระสองใบ
            </p>
            <div className="card" style={{ padding: 0 }}>
              <table>
                <thead><tr><th>เวลา</th><th>บริษัท</th><th className="num">ยอด</th><th>เหตุผล</th><th /></tr></thead>
                <tbody>
                  {needs.map((j) => (
                    <tr key={j.id}>
                      <td>{new Date(j.created_at).toLocaleString('th-TH')}</td>
                      <td>{j.company_name ?? '—'}</td>
                      <td className="num">{money(j.amount)}</td>
                      <td style={{ fontSize: 12.5 }}>{j.error ?? j.status}</td>
                      <td>
                        {boss && (
                          <form action={clearJob} className="inline">
                            <input type="hidden" name="id" value={j.id} />
                            <input name="note" placeholder="ดูแล้วพบว่า…" />
                            <button type="submit">ปิดงาน</button>
                          </form>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        <h2>บอทจะคีย์อะไร เทียบกับที่บัญชีคีย์จริง</h2>
        <p className="note">
          นี่คือเหตุผลที่รัน SHADOW ก่อน ถ้าตรงกันติดกันสักสองสัปดาห์ค่อยเปลี่ยนเป็น LIVE
          ถ้าไม่ตรงแปลว่าเจอบั๊กก่อนที่มันจะเสียหาย
        </p>
        <div className="card" style={{ padding: 0 }}>
          <table>
            <thead>
              <tr><th>เวลา</th><th>บริษัท</th><th className="num">บอทจะคีย์</th>
                  <th className="num">ยอดในใบตัด</th><th>บัญชีคีย์จริง</th><th>ตรงกัน</th></tr>
            </thead>
            <tbody>
              {shadow.map((r) => (
                <tr key={r.job_id}>
                  <td>{new Date(r.created_at).toLocaleString('th-TH')}</td>
                  <td>{r.company_name}</td>
                  <td className="num">{money(r.bot_amount)}</td>
                  <td className="num">{money(r.draft_amount)}</td>
                  <td>{r.human_receipt_no ?? <span className="muted">ยังไม่คีย์</span>}</td>
                  <td>
                    {!r.human_receipt_no ? '—'
                      : r.amount_agrees
                        ? <span className="pill GREEN"><i />ตรง</span>
                        : <span className="pill RED"><i />ไม่ตรง</span>}
                  </td>
                </tr>
              ))}
              {shadow.length === 0 && <tr><td colSpan={6} className="empty">ยังไม่มีงานที่บอทเสนอ</td></tr>}
            </tbody>
          </table>
        </div>

        <h2>บอทติดต่อเข้ามาล่าสุด</h2>
        <div className="card" style={{ padding: 0 }}>
          <table>
            <thead><tr><th>เวลา</th><th>เครื่อง</th><th>งาน</th><th>ผล</th><th>รายละเอียด</th></tr></thead>
            <tbody>
              {runs.map((r, k) => (
                <tr key={k}>
                  <td>{new Date(r.started_at).toLocaleString('th-TH')}</td>
                  <td>{r.worker}</td>
                  <td>{r.kind ?? r.note ?? '—'}</td>
                  <td>{r.ok === null ? '—' : r.ok ? 'สำเร็จ' : 'ไม่สำเร็จ'}</td>
                  <td style={{ fontSize: 11.5 }} className="muted">
                    {r.detail ? JSON.stringify(r.detail) : ''}
                  </td>
                </tr>
              ))}
              {runs.length === 0 && <tr><td colSpan={5} className="empty">บอทยังไม่เคยติดต่อเข้ามา</td></tr>}
            </tbody>
          </table>
        </div>
      </main>
    </div>
  );
}

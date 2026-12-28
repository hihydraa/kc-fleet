import PortalNav from './nav';
import { requirePortalUser } from '@/lib/portal-auth';
import { overview, openInvoices, recentFills, vehicles } from '@/lib/portal-data';
import { money, freshness, STATUS_LABEL, type CreditStatus } from '@/lib/credit';

export const dynamic = 'force-dynamic';

export default async function PortalHome() {
  const me = await requirePortalUser();
  const [ov, open, fills, cars] = await Promise.all([
    overview(me.company_id),
    openInvoices(me.company_id),
    recentFills(me.company_id, 8),
    vehicles(me.company_id),
  ]);

  const st = (ov?.credit_status ?? 'UNKNOWN') as CreditStatus;
  const f = freshness(ov?.captured_at ?? null);
  const outstanding = open.reduce((s, i) => s + Number(i.outstanding), 0);
  const overdue = open.filter((i) => i.overdue_days > 0);
  const overdueSum = overdue.reduce((s, i) => s + Number(i.outstanding), 0);
  const pending = open.filter((i) => i.pending_status).length;
  const activeCars = cars.filter((c) => c.status === 'ACTIVE').length;
  const limit = Number(ov?.credit_limit ?? 0);
  const used = Math.max(0, limit - Number(ov?.available ?? 0));
  const usedPct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;

  return (
    <div className="pwrap">
      <PortalNav active="/portal" user={me} />
      <main className="pmain">
        <h1>ภาพรวมของ {me.company_name}</h1>
        <p className="lede">
          รหัสลูกค้า {me.vansale_customer_code} · ข้อมูลวงเงินอัปเดต
          <b className={f.stale ? ' stale' : undefined}> {f.text}</b>
        </p>

        {/* One number, as big as it deserves: this is why they opened the page. */}
        <div className={'phero ' + st}>
          <div className="left">
            <div className="cap">วงเงินที่ใช้ได้ตอนนี้</div>
            <div className="amt">{money(ov?.available)}<small>บาท</small></div>
            <div className="state"><i />{STATUS_LABEL[st]}</div>
          </div>
          <div>
            <div className="track"><i style={{ width: usedPct + '%' }} /></div>
            <div className="meta">
              ใช้ไปแล้ว {money(used)} จากวงเงิน {money(ov?.credit_limit)} บาท
            </div>
          </div>
        </div>

        <div className="pstats">
          <div className="pstat">
            <span>ยอดค้างชำระทั้งหมด</span>
            <b>{money(outstanding)}</b>
            <em>{open.length} บิล</em>
          </div>
          <div className={'pstat' + (overdue.length ? ' RED' : '')}>
            <span>เกินกำหนดชำระ</span>
            <b>{overdue.length ? money(overdueSum) : '—'}</b>
            <em>{overdue.length ? overdue.length + ' บิล' : 'ไม่มี'}</em>
          </div>
          <div className="pstat">
            <span>รถที่ใช้งาน</span>
            <b>{activeCars}</b>
            <em>จากทั้งหมด {cars.length} คัน</em>
          </div>
        </div>

        {Number(ov?.provisional_outstanding ?? 0) > 0 && (
          <div className="okbox">
            รวมยอดชำระที่เพิ่งแจ้งเข้ามา <b>{money(ov?.provisional_outstanding)} บาท</b> ไว้ในวงเงินแล้ว
            ใช้ได้ทันทีระหว่างรอฝ่ายบัญชีบันทึกใบรับชำระ
          </div>
        )}

        {overdue.length > 0 && (
          <div className="warnbox">
            มีบิลเกินกำหนดชำระ {overdue.length} ใบ รวม {money(overdueSum)} บาท —
            <a href="/portal/invoices"> ดูและชำระ</a>
          </div>
        )}
        {pending > 0 && (
          <div className="card" style={{ fontSize: 13 }}>
            มี {pending} บิลที่แจ้งชำระแล้วและกำลังรอฝ่ายบัญชีตรวจสอบ
            ยอดใน Vansale จะอัปเดตหลังบัญชีบันทึกใบรับชำระ
          </div>
        )}

        <h2>บิลที่ค้างอยู่</h2>
        <div className="ptable">
          <table>
            <thead>
              <tr>
                <th>เลขที่บิล</th><th>วันที่</th><th>ครบกำหนด</th>
                <th className="num">ยอดค้าง</th><th>สถานะ</th>
              </tr>
            </thead>
            <tbody>
              {open.slice(0, 10).map((i) => (
                <tr key={i.id}>
                  <td className="lead">{i.document_no}</td>
                  <td data-label="วันที่">{i.doc_date ? new Date(i.doc_date).toLocaleDateString('th-TH') : '—'}</td>
                  <td data-label="ครบกำหนด">
                    {i.due_date ? new Date(i.due_date).toLocaleDateString('th-TH') : '—'}
                    {i.overdue_days > 0 && (
                      <span style={{ color: 'var(--bad)', fontSize: 11.5 }}> (+{i.overdue_days} วัน)</span>
                    )}
                  </td>
                  <td className="num" data-label="ยอดค้าง"><b>{money(i.outstanding)}</b></td>
                  <td data-label="สถานะ">
                    {i.pending_status
                      ? <span className="pill AMBER"><i />แจ้งชำระแล้ว รอบัญชี</span>
                      : i.overdue_days > 0
                        ? <span className="pill RED"><i />เกินกำหนด</span>
                        : <span className="pill GREEN"><i />ยังไม่ถึงกำหนด</span>}
                  </td>
                </tr>
              ))}
              {open.length === 0 && <tr><td colSpan={5} className="empty">ไม่มีบิลค้างชำระ</td></tr>}
            </tbody>
          </table>
        </div>
        {open.length > 10 && <p className="note"><a href="/portal/invoices">ดูทั้งหมด {open.length} บิล →</a></p>}

        <h2>การเติมล่าสุด</h2>
        <div className="ptable">
          <table>
            <thead>
              <tr><th>ทะเบียน</th><th>เวลา</th><th>หัวจ่าย</th><th className="num">ลิตร</th><th className="num">ยอด</th></tr>
            </thead>
            <tbody>
              {fills.map((s) => (
                <tr key={s.id}>
                  <td className="lead">{s.plate ?? '—'}</td>
                  <td data-label="เวลา">{new Date(s.started_at).toLocaleString('th-TH')}</td>
                  <td data-label="หัวจ่าย">{s.pump_code}</td>
                  <td className="num" data-label="ลิตร">{s.litres ? Number(s.litres).toLocaleString('th-TH') : '—'}</td>
                  <td className="num" data-label="ยอด">{s.amount ? money(s.amount) : '—'}</td>
                </tr>
              ))}
              {fills.length === 0 && <tr><td colSpan={5} className="empty">ยังไม่มีรายการเติม</td></tr>}
            </tbody>
          </table>
        </div>
      </main>
    </div>
  );
}

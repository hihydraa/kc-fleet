import Nav from '@/components/Nav';
import SchemaBanner from '@/components/SchemaBanner';
import { q } from '@/lib/db';
import { requireUser, canEdit } from '@/lib/auth';
import { money, freshness } from '@/lib/credit';
import ImportForm from './import-form';
import CleanupForm from './cleanup-form';
import { importedBranches } from '@/lib/invoice-cleanup';

export const dynamic = 'force-dynamic';

type Inv = {
  id: string; document_no: string; doc_date: string | null; customer_code: string;
  customer_name: string | null; fleet_company_name: string | null; is_fleet_customer: boolean;
  amount: string; paid: string; outstanding: string; payment_status: string | null;
  overdue_days: number; state: 'PAID' | 'OPEN' | 'OVERDUE'; due_date: string | null;
  status_as_of: string;
};
type Sum = {
  company_id: string; vansale_customer_code: string; name: string;
  open_invoices: string; outstanding_total: string;
  overdue_invoices: string; overdue_total: string;
  worst_overdue_days: number | null; captured_at: string | null;
};

const STATE_LABEL = { PAID: 'ชำระแล้ว', OPEN: 'ค้างอยู่', OVERDUE: 'เกินกำหนด' } as const;
const STATE_PILL = { PAID: 'GREEN', OPEN: 'AMBER', OVERDUE: 'RED' } as const;

export default async function Invoices({
  searchParams,
}: { searchParams: Promise<{ company?: string; state?: string }> }) {
  const me = await requireUser();
  const editable = canEdit(me);
  const sp = await searchParams;

  const where: string[] = [];
  const args: unknown[] = [];
  if (sp.company) { args.push(sp.company); where.push('customer_code = $' + args.length); }
  if (sp.state === 'open') where.push("state <> 'PAID'");
  if (sp.state === 'overdue') where.push("state = 'OVERDUE'");

  const [rows, sums, newest] = await Promise.all([
    q<Inv>(
      `select * from invoice_view
       ${where.length ? 'where ' + where.join(' and ') : ''}
       order by (state = 'PAID'), overdue_days desc, doc_date desc nulls last
       limit 400`,
      args
    ),
    q<Sum>(`select * from company_outstanding order by overdue_total desc, outstanding_total desc`),
    q<{ captured_at: string | null; n: string }>(
      `select max(captured_at) as captured_at, count(*) as n from vansale_invoices`
    ),
  ]);

  const asOf = freshness(newest[0]?.captured_at ?? null);
  const total = Number(newest[0]?.n ?? 0);

  return (
    <div className="shell">
      <Nav active="/invoices" user={me} />
      <main>
        <SchemaBanner />
        <h1>บิลจาก Vansale</h1>
        <p className="lede">
          สำเนาบิลขายเชื่อจากรายงาน <b>สถานะ ขายเชื่อ</b> ของ Vansale ตัวจริงอยู่ที่ Vansale เสมอ
          ที่นี่เก็บไว้เพื่อให้ลูกค้าและหน้าลานดูได้เร็วโดยไม่ต้องเปิด Vansale ทุกครั้ง
        </p>

        <div className="warnbox">
          <b>สถานะการชำระในรายงานเป็นสถานะ ณ วันที่รันรายงาน ไม่ใช่ ณ วันที่ในบิล</b> —
          บิลที่ลงวันที่เดือนก่อนอาจขึ้นว่าชำระแล้ว เพราะเพิ่งจ่ายเมื่อวาน ทุกแถวจึงมีเวลาที่ดึงข้อมูลกำกับ
          ข้อมูลชุดนี้ดึงเมื่อ <b className={asOf.stale ? 'stale' : undefined}>{asOf.text}</b>
          {' · '}มีทั้งหมด {total.toLocaleString('th-TH')} บิล
        </div>

        {editable && <ImportForm />}
        {me.role === 'SUPERADMIN' && <CleanupForm branches={await importedBranches()} />}

        <h2>ยอดค้างรายบริษัท</h2>
        <div className="card" style={{ padding: 0 }}>
          <table>
            <thead>
              <tr>
                <th>บริษัท</th><th>รหัส</th><th className="num">บิลค้าง</th>
                <th className="num">ยอดค้างรวม</th><th className="num">บิลเกินกำหนด</th>
                <th className="num">ยอดเกินกำหนด</th><th className="num">ค้างนานสุด</th><th></th>
              </tr>
            </thead>
            <tbody>
              {sums.map((s) => (
                <tr key={s.company_id}>
                  <td>{s.name}</td>
                  <td><span className="tag">{s.vansale_customer_code}</span></td>
                  <td className="num">{s.open_invoices}</td>
                  <td className="num">{money(s.outstanding_total)}</td>
                  <td className="num" style={Number(s.overdue_invoices) > 0 ? { color: 'var(--bad)' } : undefined}>
                    {s.overdue_invoices}
                  </td>
                  <td className="num" style={Number(s.overdue_total) > 0 ? { color: 'var(--bad)', fontWeight: 600 } : undefined}>
                    {Number(s.overdue_total) > 0 ? money(s.overdue_total) : '—'}
                  </td>
                  <td className="num">{s.worst_overdue_days ? s.worst_overdue_days + ' วัน' : '—'}</td>
                  <td><a href={'/invoices?company=' + s.vansale_customer_code}>ดูบิล</a></td>
                </tr>
              ))}
              {sums.length === 0 && <tr><td colSpan={8} className="empty">ยังไม่มีบริษัทลูกค้า</td></tr>}
            </tbody>
          </table>
        </div>

        <h2>
          รายการบิล ({rows.length}{rows.length === 400 ? '+ แสดง 400 แรก' : ''})
          {' · '}<a href="/invoices">ทั้งหมด</a>
          {' · '}<a href="/invoices?state=open">เฉพาะที่ค้าง</a>
          {' · '}<a href="/invoices?state=overdue">เฉพาะที่เกินกำหนด</a>
          {sp.company && <> {' · '}<span className="tag">{sp.company}</span></>}
        </h2>
        <div className="card" style={{ padding: 0 }}>
          <table>
            <thead>
              <tr>
                <th>เลขที่เอกสาร</th><th>วันที่</th><th>ลูกค้า</th>
                <th className="num">มูลค่า</th><th className="num">ชำระแล้ว</th>
                <th className="num">ค้างชำระ</th><th>ครบกำหนด</th><th>สถานะ</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td><b>{r.document_no}</b></td>
                  <td>{r.doc_date ? new Date(r.doc_date).toLocaleDateString('th-TH') : '—'}</td>
                  <td>
                    {r.fleet_company_name ?? r.customer_name ?? '—'}
                    {!r.is_fleet_customer && (
                      <span className="tag" style={{ marginLeft: 6, color: 'var(--warn)' }}>
                        {r.customer_code} ไม่อยู่ในระบบ
                      </span>
                    )}
                  </td>
                  <td className="num">{money(r.amount)}</td>
                  <td className="num">{money(r.paid)}</td>
                  <td className="num"><b>{Number(r.outstanding) !== 0 ? money(r.outstanding) : '—'}</b></td>
                  <td>
                    {r.due_date ? new Date(r.due_date).toLocaleDateString('th-TH') : '—'}
                    {r.overdue_days > 0 && (
                      <span style={{ color: 'var(--bad)', fontSize: 11.5 }}> (+{r.overdue_days} วัน)</span>
                    )}
                  </td>
                  <td><span className={'pill ' + STATE_PILL[r.state]}><i />{STATE_LABEL[r.state]}</span></td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr><td colSpan={8} className="empty">ยังไม่มีบิล — นำเข้าจากรายงาน Vansale ด้านบนก่อน</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </main>
    </div>
  );
}

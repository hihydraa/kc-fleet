import Nav from '@/components/Nav';
import { requireUser } from '@/lib/auth';
import { q } from '@/lib/db';
import { money, freshness, STATUS_LABEL, ALLOC_LABEL, type CreditStatus } from '@/lib/credit';

export const dynamic = 'force-dynamic';

type Row = {
  company_id: string;
  vansale_customer_code: string;
  name: string;
  allocation_mode: string;
  credit_limit: string;
  available: string;
  overdue_amount: string;
  overdue_days: number;
  credit_status: CreditStatus;
  captured_at: string | null;
};

export default async function Home({ searchParams }: { searchParams: Promise<{ status?: string; q?: string }> }) {
  const me = await requireUser();
  const [[stats], rows] = await Promise.all([
    q<{ vehicles: string; untagged: string }>(`
    select
      (select count(*) from vehicles where status = 'ACTIVE')                    as vehicles,
      (select count(*) from vehicles v where v.status = 'ACTIVE'
         and not exists (select 1 from vehicle_tags t
                         where t.vehicle_id = v.id and t.unbound_at is null))    as untagged
  `),
    q<Row>(`select * from company_credit where active order by credit_status, name`),
  ]);

  const params = await searchParams;
  const query = typeof params.q === 'string' ? params.q.trim() : '';
  const vehicles = Number(stats.vehicles);
  const missing = Number(stats.untagged);
  const coverage = vehicles ? (vehicles - missing) * 100 / vehicles : 0;
  const colors = { GREEN: '#217e69', AMBER: '#efa523', RED: '#da485a', UNKNOWN: '#8999af' };
  const statuses = Object.keys(colors) as CreditStatus[];
  const filter = statuses.find(k => k === params.status);
  const visible = rows.filter(r => (!filter || filter === r.credit_status) &&
    (r.name + ' ' + r.vansale_customer_code).toLowerCase().includes(query.toLowerCase()));
  const stale = rows.filter(r => freshness(r.captured_at).stale).length;
  const url = (status?: string) => '/?' + new URLSearchParams({q: query, status: status || ''}) + '#credit';

  const known = rows.filter(r => r.credit_limit != null && r.captured_at);
  const top = known.sort((a,b) => Number(b.credit_limit) - Number(a.credit_limit)).slice(0,12);
  const peak = Math.max(1, Number(top[0]?.credit_limit || 0));
  const total = known.reduce((sum,r) => sum + Math.round(Number(r.credit_limit)*100),0)/100;
  return (
    <div className="shell dashboard">
      <Nav active="/" user={me} />
      <main>
        <header className="overview">
          <div>
            <p>KC Fleet　 /　 สาขาสีดา</p>
            <h1>สวัสดี คุณ{me.display_name || me.username}</h1>
            <div className="actions">
              <a href="/forecourt">เปิดจอหน้าลาน　↗</a>
              <a href="/slips">ตรวจสลิป　↗</a>
            </div>
          </div>
          <div className="wallet">
            <span>วงเงินรวมตามสำเนา</span><strong>Vansale</strong>
            <b>{known.length ? '฿'+money(total) : '—'}</b>
            <small>มีข้อมูล {known.length} จาก {rows.length} บริษัท · เก่าหรือขาด {stale}</small>
          </div>
        </header>
        <div className="summary">
          <section className="card limits">
            <h2>วงเงินเครดิตรายบริษัท</h2>
            <p>สูงสุด 12 อันดับ · บาท</p>
            {peak > 0 && top.some(r => Number(r.credit_limit)>0) ? (
              <div className="columns">
                {top.map(r => (
                  <a key={r.company_id}
                    href={'/?q='+encodeURIComponent(r.vansale_customer_code)+'#credit'}
                    title={r.name+' · '+money(r.credit_limit)+' บาท · '+freshness(r.captured_at).text}>
                    <span>{Number(r.credit_limit).toLocaleString('th-TH',{notation:'compact'})}</span>
                    <i style={{height:Math.max(0,Number(r.credit_limit))/peak*70+'%'}} />
                    <small>{r.vansale_customer_code}</small>
                  </a>
                ))}
              </div>
            ) : <div className="empty">ยังไม่มีวงเงินสำหรับแสดงกราฟ　<a href="/credit">ตรวจข้อมูล Vansale →</a></div>}
          </section>
          <div className="metrics">
            <a href="/companies"><span>บริษัทที่ใช้งาน</span><b>{rows.length}</b><small>บริษัท</small></a>
            <a href="/vehicles"><span>รถที่ใช้งาน</span><b>{vehicles}</b><small>คัน</small></a>
            <a href="/tags"><span>รอผูกแท็ก RFID</span><b className={missing ? 'stale' : ''}>{missing}</b><small>คัน</small></a>
            <a href="/credit"><span>ข้อมูลเก่าหรือขาด</span><b className={stale ? 'stale' : ''}>{stale}</b><small>บริษัท</small></a>
          </div>
        </div>
        <div className="charts">
          <section className="card">
            <h2>การผูกแท็ก RFID</h2>
            <div className="coverage">
              <div className="ring" style={{background: 'conic-gradient(#255af5 '+coverage+'%, #e6edf5 0)'}}>
                <b>{vehicles ? Math.floor(coverage)+'%' : '—'}</b>
              </div>
              <div>ผูกแล้ว <strong>{vehicles - missing} / {vehicles}</strong> คัน
                <p>{!vehicles ? 'ยังไม่มีรถที่ใช้งาน' : missing ? 'ยังขาด '+missing+' คัน' : 'ผูกครบทุกคันแล้ว'}</p>
                <a href="/tags">จัดการแท็ก →</a>
              </div>
            </div>
          </section>
          <section className="card">
            <h2>เครดิตตามข้อมูลล่าสุด <small>เลือกแถบเพื่อดูรายชื่อ</small></h2>
            {statuses.map(k => {
              const count = rows.filter(r => r.credit_status === k).length;
              return <a key={k} className="bar" href={url(k)} aria-current={filter === k}>
                {STATUS_LABEL[k]}<span><i style={{background:colors[k],width:100*count/(rows.length || 1)+'%'}} /></span>
                <b>{count}</b>
              </a>;
            })}
          </section>
        </div>
        {stale > 0 && <div className="warnbox">มี {stale} บริษัทที่ข้อมูลเกิน 30 นาทีหรือยังไม่มีข้อมูล ตรวจสอบก่อนอนุมัติเติมน้ำมัน　<a href="/credit">ซิงก์ Vansale →</a></div>}
        <div id="credit" className="tools">
          <h2>เครดิตรายบริษัท · {visible.length} ราย</h2>
          <form action="/#credit" method="get">
            <input aria-label="ค้นหาบริษัท" name="q" key={query} defaultValue={query} placeholder="ชื่อบริษัท / รหัส Vansale" />
            <select name="status" aria-label="สถานะเครดิต" defaultValue={filter || ''} key={filter || 'all'}>
              <option value="">ทุกสถานะ</option>
              {statuses.map(k => <option key={k} value={k}>{STATUS_LABEL[k]}</option>)}
            </select>
            <button>ค้นหา</button><a href="/">ล้าง</a>
          </form>
        </div>
        <div className="card" style={{ padding: 0 }}>
          <table>
            <thead>
              <tr>
                <th>บริษัท</th>
                <th>รหัส Vansale</th>
                <th className="num">วงเงิน</th>
                <th className="num">ใช้ได้จริง</th>
                <th className="num">เกินกำหนด</th>
                <th>สถานะ</th>
                <th>โหมดตัดรับชำระ</th>
                <th>ดึงข้อมูลเมื่อ</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((r) => {
                const f = freshness(r.captured_at);
                return (
                  <tr key={r.company_id}>
                    <td><strong>{r.name}</strong></td>
                    <td><span className="tag">{r.vansale_customer_code}</span></td>
                    <td className="num">{money(r.credit_limit)}</td>
                    <td className="num">{money(r.available)}</td>
                    <td className="num">
                      {Number(r.overdue_amount) > 0
                        ? money(r.overdue_amount) + ' (' + r.overdue_days + ' วัน)'
                        : '—'}
                    </td>
                    <td>
                      <span className={'pill ' + r.credit_status}>
                        <i />{STATUS_LABEL[r.credit_status]}
                      </span>{f.stale && <div className="stale">ตรวจสอบข้อมูล</div>}
                    </td>
                    <td>{ALLOC_LABEL[r.allocation_mode] ?? r.allocation_mode}</td>
                    <td className={f.stale ? 'stale' : undefined}>{f.text}</td>
                  </tr>
                );
              })}
              {visible.length === 0 && (
                <tr><td colSpan={8} className="empty">{rows.length ? 'ไม่พบรายการที่ตรงกัน' : 'ยังไม่มีบริษัทลูกค้า'}</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="note">
          <b>ใช้ได้จริง</b> = วงเงินคงเหลือใน Vansale บวกวงเงินชั่วคราวจากสลิปที่รับแล้วแต่ยังไม่ได้คีย์เข้า Vansale
          ตัวเลขนี้คือตัวที่จอหน้าลานใช้ตัดสินใจ ไม่ใช่วงเงินคงเหลือดิบ
        </p>
      </main>
    </div>
  );
}

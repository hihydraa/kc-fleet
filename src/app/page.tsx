import { revalidatePath } from 'next/cache';
import { isMock } from '@/lib/easyslip';
import Nav from '@/components/Nav';
import SchemaBanner from '@/components/SchemaBanner';
import { requireUser, requireSuperadmin } from '@/lib/auth';
import { q } from '@/lib/db';
import { money, freshness, STATUS_LABEL, ALLOC_LABEL, type CreditStatus } from '@/lib/credit';

export const dynamic = 'force-dynamic';

async function seedSimulation() {
  'use server';
  const admin = await requireSuperadmin();
  await q(`with companies as (
  insert into fleet_companies (vansale_customer_code,name,credit_limit,credit_term_days,note)
  select 'SIM-KC-'||n, '[SIM] สีดา '||n, 100000, 30, 'KC Fleet simulation v1'
  from generate_series(1,3) n
  on conflict (vansale_customer_code) do nothing
  returning id,vansale_customer_code as code,name
), cars as (
  insert into vehicles (company_id,plate,vehicle_type,note)
  select id,code,'รถทดสอบ','KC Fleet simulation v1' from companies
  returning id,plate
), tags as (
  insert into vehicle_tags(vehicle_id,tid,epc,created_by)
  select id,'T-'||plate,'E-'||plate,$1 from cars
), snapshots as (
  insert into vansale_credit_snapshots(company_id,credit_limit,credit_remaining,overdue_amount,overdue_days,source)
  select id,100000,case code when 'SIM-KC-1' then 73400 when 'SIM-KC-2' then 8900 else -3250 end,
    case when code='SIM-KC-3' then 18600 else 0 end,case when code='SIM-KC-3' then 21 else 0 end,'simulation'
  from companies
), bills as (
  insert into vansale_invoices(document_no,doc_date,customer_code,customer_name,amount,outstanding,status_as_of,doc_note)
  select code||'-INV-'||seq,current_date-(3-seq),code,name,total,total,now(),'KC Fleet simulation v1'
  from companies cross join (values(1,900),(2,12000)) b(seq,total)
)
insert into audit_log(actor,action,entity,entity_id)
select $1,'simulation_seed','fleet_company',id::text from companies`, [admin.username]);
  revalidatePath('/');
  revalidatePath('/forecourt');
  revalidatePath('/slips');
  revalidatePath('/invoices');
}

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
  const filter = params.status === 'STALE' ? 'STALE' : statuses.find(k => k === params.status);
  const visible = rows.filter(r => (filter === 'STALE' ? freshness(r.captured_at).stale : !filter || filter === r.credit_status) &&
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
        <SchemaBanner />
        <header className="overview">
          <div><h1>ภาพรวมสาขาสีดา</h1><p>โหลดหน้าเมื่อ {new Date().toLocaleString('th-TH',{timeZone:'Asia/Bangkok',dateStyle:'medium',timeStyle:'short'})} น.</p></div>
          <div className="actions"><a href="/slips">ตรวจสลิป</a><a href="/forecourt">เปิดจอหน้าลาน　↗</a></div>
        </header>
        {me.role === 'SUPERADMIN' && (
          <details className="card" style={{marginBottom:16}}>
            <summary style={{cursor:'pointer',fontWeight:700}}>Simulation · ทดสอบในระบบจริง</summary>
            <p>สร้างบริษัท รถ และแท็ก 3 ชุด พร้อมบิลค้าง 6 ใบในฐานข้อมูลจริง ข้อมูลจะรวมในยอดสรุปและยังอยู่หลังออกจากระบบ</p>
            <p>SIM-KC-1 วงเงินปกติ · SIM-KC-2 ใกล้เต็ม · SIM-KC-3 เกินวงเงิน</p>
            {['SIM-KC-1','SIM-KC-2','SIM-KC-3'].every(code=>rows.some(r=>r.vansale_customer_code===code)) ?
              <p>พบรหัสทดสอบครบ 3 บริษัทแล้ว เลือกรถและบริษัทที่มีรหัส SIM เท่านั้น</p> :
              <form action={seedSimulation}><button type="submit">เพิ่มข้อมูล SIM ลงฐานข้อมูลจริง</button></form>}
            <p>{isMock() ? 'โหมดตรวจสลิปจำลอง ใช้ไฟล์ตัวอย่างกับบริษัท [SIM] เท่านั้น' : 'เปิดใช้งาน EasySlip จริงอยู่ หากฝึกรับชำระให้เลือกโหมดฝึกด้านล่าง'}</p>
            <p><a href="/forecourt">1. จอหน้าลาน</a>　<a href={isMock()?'/slips':'/slips?practice=1'}>2. ตรวจสลิป{!isMock() && ' (โหมดฝึก)'}</a>　<a href="/allocations">3. ตัดรับชำระ</a></p>
            <a href="/forecourt?practice=1">ฝึกโดยไม่บันทึกยอด</a>　<a href="/slips?practice=1">ฝึกรับชำระ</a>
          </details>
        )}
        <div className="board">
          <section className="card balance">
            <h2>วงเงินรวมตามสำเนา Vansale</h2>
            <strong>{known.length ? '฿'+money(total) : '—'}</strong>
            <p>มีข้อมูล {known.length} จาก {rows.length} บริษัท</p>
            <a href="/credit">ตรวจสอบการซิงก์　↗</a>
          </section>
          <section className="card">
            <h2>สถานะเครดิต <small>จำนวนบริษัท</small></h2>
            {statuses.map(k => {
              const count = rows.filter(r => r.credit_status === k).length;
              return <a key={k} className="bar" href={url(k)} aria-current={filter === k}>
                {k === 'GREEN' ? 'ในวงเงิน' : STATUS_LABEL[k]}<span><i style={{background:colors[k],width:100*count/(rows.length || 1)+'%'}} /></span>
                <b>{count}</b>
              </a>;
            })}
          </section>
          <section className="card queue">
            <h2>รายการที่ต้องตรวจสอบ</h2>
            <a href="/?status=STALE#credit">ข้อมูลเก่าหรือขาด<b>{stale} บริษัท</b></a>
            <a href="/?status=RED#credit">เกินวงเงิน<b>{rows.filter(r=>r.credit_status==='RED').length} บริษัท</b></a>
            <a href="/tags">รอผูกแท็ก<b>{missing} คัน</b></a>
          </section>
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
          <section className="card">
            <h2>การผูกแท็ก RFID <a href="/vehicles">ทะเบียนรถ ↗</a></h2>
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
        </div>
        {stale > 0 && <div className="warnbox">มี {stale} บริษัทที่ข้อมูลเกิน 30 นาทีหรือยังไม่มีข้อมูล ตรวจสอบก่อนอนุมัติเติมน้ำมัน　<a href="/credit">ซิงก์ Vansale →</a></div>}
        <div id="credit" className="tools">
          <h2>เครดิตรายบริษัท · {visible.length} ราย</h2>
          <form action="/#credit" method="get">
            <input aria-label="ค้นหาบริษัท" name="q" key={query} defaultValue={query} placeholder="ชื่อบริษัท / รหัส Vansale" />
            <select name="status" aria-label="สถานะเครดิต" defaultValue={filter || ''} key={filter || 'all'}>
              <option value="">ทุกสถานะ</option><option value="STALE">ข้อมูลเก่าหรือขาด</option>
              {statuses.map(k => <option key={k} value={k}>{k === 'GREEN' ? 'ในวงเงิน' : STATUS_LABEL[k]}</option>)}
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
                      <span className={'pill ' + (f.stale && r.credit_status === 'GREEN' ? 'UNKNOWN' : r.credit_status)}>
                        <i />{f.stale && r.credit_status === 'GREEN' ? 'รอยืนยันวงเงิน' : STATUS_LABEL[r.credit_status]}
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

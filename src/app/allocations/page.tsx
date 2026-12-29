import Nav from '@/components/Nav';
import SchemaBanner from '@/components/SchemaBanner';
import { q } from '@/lib/db';
import { requireUser, canEdit } from '@/lib/auth';
import { money, ALLOC_LABEL } from '@/lib/credit';
import { confirmDraft, rejectDraft, markKeyed, reproposePartial } from './actions';

export const dynamic = 'force-dynamic';

type Draft = {
  id: string; company_name: string; vansale_customer_code: string;
  trans_ref: string; amount: string; allocated: string; remainder: string;
  mode: string; status: string; line_count: string; provisional_open: string;
  created_at: string; confirmed_by: string | null; keyed_by: string | null;
  vansale_receipt_no: string | null; note: string | null; verifier: string;
};
type Line = {
  draft_id: string; document_no: string; amount: string;
  outstanding_before: string; partial: boolean;
};

const STATUS: Record<string, { label: string; pill: string }> = {
  DRAFT:     { label: 'รอบัญชีคอนเฟิร์ม', pill: 'AMBER' },
  CONFIRMED: { label: 'รอคีย์เข้า Vansale', pill: 'AMBER' },
  KEYED:     { label: 'คีย์แล้ว', pill: 'GREEN' },
  REJECTED:  { label: 'ยกเลิก', pill: 'RED' },
  CANCELLED: { label: 'ยกเลิก', pill: 'RED' },
};

export default async function Allocations({
  searchParams,
}: { searchParams: Promise<{ status?: string }> }) {
  const me = await requireUser();
  const editable = canEdit(me);
  const sp = await searchParams;

  const where = sp.status === 'open' ? `where status in ('DRAFT','CONFIRMED')` : '';
  const [drafts, lines] = await Promise.all([
    q<Draft>(`select * from allocation_view ${where} order by created_at desc limit 150`),
    q<Line>(
      `select l.* from allocation_lines l
       join allocation_drafts d on d.id = l.draft_id
       order by l.document_no`
    ),
  ]);
  const byDraft = new Map<string, Line[]>();
  for (const l of lines) {
    const arr = byDraft.get(l.draft_id) ?? [];
    arr.push(l);
    byDraft.set(l.draft_id, arr);
  }

  return (
    <div className="shell">
      <Nav active="/allocations" user={me} />
      <main>
        <SchemaBanner />
        <h1>ตัดรับชำระ</h1>
        <p className="lede">
          ทุกแถวคือ <b>ข้อเสนอ</b> ว่าสลิปใบนี้ควรล้างบิลใบไหนบ้าง ยังไม่มีอะไรถูกเขียนเข้า Vansale
          จนกว่าคนจะกดยืนยันและคีย์เข้าไปจริง
        </p>

        <div className="card">
          <h2 style={{ marginTop: 0 }}>ลำดับที่เงินเดินทาง</h2>
          <ol style={{ margin: '0 0 0 18px', fontSize: 13, lineHeight: 1.9 }}>
            <li>สลิปผ่านการตรวจ → <b>ออกวงเงินชั่วคราวทันที</b> ลูกค้าเติมต่อได้เลยไม่ต้องรอบัญชี</li>
            <li>ระบบเสนอการตัดบิลแบบเก่าก่อน และ<b>ล้างทีละใบให้ครบใบ ไม่ตัดค้างครึ่งใบ</b></li>
            <li>บัญชีตรวจแล้วกดยืนยัน (บริษัทที่ตั้งเป็นตัดอัตโนมัติจะข้ามขั้นนี้)</li>
            <li>คีย์ใบรับชำระเข้า Vansale แล้วกดบันทึกที่นี่ → <b>วงเงินชั่วคราวถูกกลบทิ้ง</b>
                เพราะ Vansale นับให้แล้ว ถ้าไม่กลบ เงินก้อนเดียวจะถูกนับสองรอบ</li>
          </ol>
        </div>

        <h2>
          รายการ ({drafts.length})
          {' · '}<a href="/allocations">ทั้งหมด</a>
          {' · '}<a href="/allocations?status=open">เฉพาะที่ยังไม่จบ</a>
        </h2>

        {drafts.length === 0 && (
          <div className="card"><p className="empty" style={{ padding: 0 }}>
            ยังไม่มีรายการ — ส่งสลิปที่หน้า <b>ตรวจสลิป</b> แล้วรายการจะมาโผล่ที่นี่
          </p></div>
        )}

        {drafts.map((d) => {
          const st = STATUS[d.status] ?? { label: d.status, pill: 'UNKNOWN' };
          const dl = byDraft.get(d.id) ?? [];
          return (
            <div className="card" key={d.id}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'baseline' }}>
                <b style={{ fontSize: 14.5 }}>{d.company_name}</b>
                <span className="tag">{d.vansale_customer_code}</span>
                <span className={'pill ' + st.pill}><i />{st.label}</span>
                <span style={{ fontSize: 12, color: 'var(--dim)' }}>
                  {ALLOC_LABEL[d.mode] ?? d.mode} · {new Date(d.created_at).toLocaleString('th-TH')}
                  {d.verifier === 'mock' && ' · สลิปจำลอง'}
                </span>
                <span style={{ marginLeft: 'auto', fontSize: 15, fontWeight: 700 }}>
                  {money(d.amount)} บาท
                </span>
              </div>

              <div style={{ fontSize: 12, color: 'var(--dim)', marginTop: 4 }}>
                เลขอ้างอิงสลิป {d.trans_ref}
                {Number(d.provisional_open) > 0 && (
                  <> · <b style={{ color: 'var(--warn)' }}>
                    วงเงินชั่วคราวที่ยังค้างอยู่ {money(d.provisional_open)}
                  </b></>
                )}
                {d.vansale_receipt_no && <> · ใบรับชำระ {d.vansale_receipt_no}</>}
              </div>

              {dl.length > 0 ? (
                <table style={{ marginTop: 10 }}>
                  <thead>
                    <tr><th>บิลที่จะล้าง</th><th className="num">ยอดค้างก่อนตัด</th><th className="num">ตัด</th><th></th></tr>
                  </thead>
                  <tbody>
                    {dl.map((l) => (
                      <tr key={l.document_no}>
                        <td><b>{l.document_no}</b></td>
                        <td className="num">{money(l.outstanding_before)}</td>
                        <td className="num">{money(l.amount)}</td>
                        <td>{l.partial && <span className="pill AMBER"><i />ตัดบางส่วน</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className="note">ไม่มีบิลที่ตัดได้ — {d.note ?? 'เงินที่โอนมาน้อยกว่ายอดบิลใบที่เก่าที่สุด'}</p>
              )}

              {Number(d.remainder) > 0 && (
                <p className="note" style={{ color: 'var(--warn)' }}>
                  เหลือ {money(d.remainder)} บาท ที่ยังไม่ได้ตัดกับบิลใด —
                  ถือเป็นรับล่วงหน้า รอรวมกับการชำระครั้งถัดไป
                </p>
              )}

              {editable && d.status === 'DRAFT' && (
                <div className="row" style={{ marginTop: 12 }}>
                  <form action={confirmDraft}>
                    <input type="hidden" name="id" value={d.id} />
                    <button type="submit">ยืนยันการตัดบิลนี้</button>
                  </form>
                  {Number(d.remainder) > 0 && (
                    <form action={reproposePartial}>
                      <input type="hidden" name="id" value={d.id} />
                      <button type="submit" className="ghost">เสนอใหม่แบบตัดเศษกับบิลถัดไป</button>
                    </form>
                  )}
                  <form action={rejectDraft} className="row" style={{ gap: 6 }}>
                    <input type="hidden" name="id" value={d.id} />
                    <input name="reason" placeholder="เหตุผลที่ยกเลิก" style={{ width: 180 }} required />
                    <button type="submit" className="danger">ยกเลิก</button>
                  </form>
                </div>
              )}

              {editable && d.status === 'CONFIRMED' && (
                <div className="row" style={{ marginTop: 12 }}>
                  <form action={markKeyed} className="row" style={{ gap: 6 }}>
                    <input type="hidden" name="id" value={d.id} />
                    <input name="receipt_no" placeholder="เลขที่ใบรับชำระใน Vansale" style={{ width: 210 }} />
                    <button type="submit">คีย์เข้า Vansale แล้ว</button>
                  </form>
                  <form action={rejectDraft} className="row" style={{ gap: 6 }}>
                    <input type="hidden" name="id" value={d.id} />
                    <input name="reason" placeholder="เหตุผลที่ยกเลิก" style={{ width: 180 }} required />
                    <button type="submit" className="danger">ยกเลิก</button>
                  </form>
                </div>
              )}

              {d.status === 'KEYED' && (
                <p className="note">
                  ยืนยันโดย {d.confirmed_by} · คีย์โดย {d.keyed_by} · วงเงินชั่วคราวถูกกลบแล้ว
                </p>
              )}
              {d.status === 'REJECTED' && (
                <p className="note" style={{ color: 'var(--bad)' }}>
                  ยกเลิกโดย {d.confirmed_by} {d.note ? '— ' + d.note : ''} · วงเงินชั่วคราวถูกดึงคืนแล้ว
                </p>
              )}
            </div>
          );
        })}
      </main>
    </div>
  );
}

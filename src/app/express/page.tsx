import Nav from '@/components/Nav';
import SchemaBanner from '@/components/SchemaBanner';
import { requireUser } from '@/lib/auth';
import { q } from '@/lib/db';
import { expressTodo, expressDone, draftLines } from '@/lib/express';
import ConfirmForm from './confirm-form';
import ManualForm from './manual-form';

export const dynamic = 'force-dynamic';

const money = (n: unknown) =>
  n == null ? '—' : Number(n).toLocaleString('th-TH', { minimumFractionDigits: 2 });
const when = (s: string | null) => (s ? new Date(s).toLocaleString('th-TH') : '—');

export default async function ExpressPage() {
  const me = await requireUser();
  const canEdit = me.role !== 'VIEWER';

  const [todo, done, companies, accounts] = await Promise.all([
    expressTodo(),
    expressDone(15),
    q<{ id: string; name: string; vansale_customer_code: string }>(
      `select id::text, name, vansale_customer_code from fleet_companies order by name`),
    q<{ id: string; bank: string; masked_account: string; is_dummy: boolean }>(
      `select id::text, bank_name as bank, masked_account, is_dummy from bank_accounts
        where active order by is_dummy, bank`),
  ]);
  const lines = await Promise.all(todo.map((r) => draftLines(r.draft_id)));
  const waiting = todo.reduce((s, r) => s + Number(r.paid_amount), 0);

  return (
    <div className="shell">
      <Nav active="/express" user={me} />
      <main>
        <SchemaBanner />
        <h1>ตัดรับชำระใน Express</h1>
        <p className="lede">
          เงินเข้าและตรวจสลิปผ่านแล้ว วงเงินของลูกค้าถูกคืนให้ทันที
          เหลือขั้นสุดท้ายคือบัญชีสาขาคีย์ใบรับชำระเข้า Express ด้วยมือ —
          ระบบไม่แตะ Express เอง จึงใช้หน้านี้เป็นรายการงานและที่บันทึกว่าทำแล้ว
        </p>

        <div className="cards4">
          <div className={'card stat' + (todo.length ? ' bad' : '')}>
            <span>รอตัดใน Express</span><b>{todo.length}</b>
            <em>{todo.length ? money(waiting) + ' บาท' : 'ไม่มีค้าง'}</em>
          </div>
          <div className="card stat">
            <span>ตัดแล้ว (ล่าสุด)</span><b>{done.length}</b>
            <em>ดูรายการด้านล่าง</em>
          </div>
          <div className={'card stat' + (todo.some((r) => r.totals_agree === false) ? ' bad' : '')}>
            <span>ยอดไม่ตรง</span>
            <b>{todo.filter((r) => r.totals_agree === false).length}</b>
            <em>ต้องตรวจก่อนคีย์</em>
          </div>
          <div className="card stat">
            <span>รับนอก Portal</span>
            <b>{todo.filter((r) => r.payment_source === 'MANUAL').length}</b>
            <em>บัญชีบันทึกเอง</em>
          </div>
        </div>

        {canEdit && <ManualForm companies={companies} accounts={accounts} />}

        <h2>รอคีย์เข้า Express</h2>
        <p className="note">
          ทวนสอบจาก <b>รายการเดินบัญชี</b> ไม่ใช่จากรูปสลิป — เลขอ้างอิง ยอด เวลา
          และบัญชีปลายทางด้านล่างคือสิ่งที่ต้องตรงกับ statement
          รูปสลิปปลอมได้ แต่รายการเดินบัญชีปลอมไม่ได้
        </p>

        {todo.length === 0 && (
          <div className="card"><p className="empty" style={{ padding: 0 }}>ไม่มีรายการค้าง</p></div>
        )}

        {todo.map((r, i) => (
          <div className="card exrow" key={r.draft_id}>
            <div className="exhead">
              <div>
                <b>{r.company_name}</b>
                <span className="muted"> · {r.vansale_customer_code}</span>
                {r.payment_source === 'MANUAL' && <span className="pill AMBER"><i />รับนอก Portal</span>}
              </div>
              <div className="examt">{money(r.paid_amount)} <small>บาท</small></div>
            </div>

            <dl className="exfacts">
              <dt>เลขอ้างอิงเงินเข้า</dt>
              <dd className="mono">{r.trans_ref ?? '—'}</dd>
              <dt>เวลาที่เงินเข้า</dt><dd>{when(r.slip_datetime)}</dd>
              <dt>ผู้โอน</dt>
              <dd>{r.sender_name ? r.sender_name + (r.sender_bank ? ' · ' + r.sender_bank : '') : '—'}</dd>
              <dt>เข้าบัญชี</dt>
              <dd>{r.receiving_account ?? r.receiver_masked ?? '—'}</dd>
              <dt>แจ้งโดย</dt><dd>{r.submitted_by ?? '—'}</dd>
              <dt>ใบรับชำระใน Vansale</dt>
              <dd>
                {r.vansale_receipt_no
                  ? <>{r.vansale_receipt_no} <span className="muted">({when(r.vansale_keyed_at)})</span></>
                  : <span className="pill AMBER"><i />ยังไม่ได้คีย์</span>}
              </dd>
            </dl>

            <div className="ptable" style={{ marginTop: 10 }}>
              <table>
                <thead>
                  <tr><th>บิลที่ต้องตัด</th><th className="num">ยอดที่ตัด</th>
                      <th className="num">ยอดค้างก่อนตัด</th><th>ตัดครบใบ</th></tr>
                </thead>
                <tbody>
                  {lines[i].map((l) => (
                    <tr key={l.document_no}>
                      <td className="lead">{l.document_no}</td>
                      <td className="num" data-label="ยอดที่ตัด">{money(l.amount)}</td>
                      <td className="num" data-label="ยอดค้างก่อนตัด">{money(l.outstanding_before)}</td>
                      <td data-label="ตัดครบใบ">{l.partial ? 'ตัดบางส่วน' : 'ครบใบ'}</td>
                    </tr>
                  ))}
                  {lines[i].length === 0 && (
                    <tr><td colSpan={4} className="empty">ยังไม่มีบิลที่เสนอตัด</td></tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className={'extotal' + (r.totals_agree === false ? ' bad' : '')}>
              {r.totals_agree === false
                ? <>ยอดไม่ตรง — บิลรวม {money(r.line_total)} + เศษ {money(r.remainder)}
                    ไม่เท่ากับเงินเข้า {money(r.paid_amount)} บาท กรุณาตรวจก่อนคีย์</>
                : <>บิลรวม {money(r.line_total)}
                    {Number(r.remainder) > 0 && <> + เศษยกไป {money(r.remainder)}</>}
                    {' '}= เงินเข้า {money(r.paid_amount)} บาท · ยอดตรง</>}
            </div>

            {canEdit && <ConfirmForm draftId={r.draft_id} />}
          </div>
        ))}

        <h2>ตัดใน Express แล้ว</h2>
        <div className="card" style={{ padding: 0 }}>
          <table>
            <thead>
              <tr><th>เวลาที่บันทึก</th><th>บริษัท</th><th className="num">ยอด</th>
                  <th>เลขที่ Express</th><th>ผู้บันทึก</th><th>หมายเหตุ</th></tr>
            </thead>
            <tbody>
              {done.map((r) => (
                <tr key={r.draft_id}>
                  <td>{when(r.express_keyed_at)}</td>
                  <td>{r.company_name}</td>
                  <td className="num">{money(r.paid_amount)}</td>
                  <td className="mono">{r.express_ref}</td>
                  <td>{r.express_keyed_by}</td>
                  <td className="muted" style={{ fontSize: 12 }}>{r.express_note ?? ''}</td>
                </tr>
              ))}
              {done.length === 0 && <tr><td colSpan={6} className="empty">ยังไม่มีรายการ</td></tr>}
            </tbody>
          </table>
        </div>
      </main>
    </div>
  );
}

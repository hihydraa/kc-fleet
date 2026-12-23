import { money, freshness } from '@/lib/credit';
import { startFilling, finishFilling, abandonSession } from './actions';
import type { Session } from './page';

const TITLE: Record<string, string> = {
  GREEN: 'เติมได้', AMBER: 'ใกล้เต็มวงเงิน', RED: 'เกินวงเงิน', UNKNOWN: 'ไม่มีข้อมูลวงเงิน',
};

export default function PumpCard({
  point, session, editable,
}: {
  point: { code: string; label: string; island: string | null };
  session: Session | null;
  editable: boolean;
}) {
  if (!session) {
    return (
      <div className="pump idle">
        <div className="pump-head"><b>{point.code}</b><span>{point.label}</span></div>
        <div className="pump-wait">รอรถ</div>
      </div>
    );
  }

  const st = session.credit_status_at_read ?? 'UNKNOWN';
  const unknownTag = !session.plate;
  const f = freshness(session.captured_at_read);

  return (
    <div className={'pump ' + st}>
      <div className="pump-head">
        <b>{point.code}</b><span>{point.label}</span>
        <em>{session.status === 'FILLING' ? 'กำลังเติม' : 'รอตัดสินใจ'}</em>
      </div>

      {unknownTag ? (
        <>
          <div className="pump-state">ไม่รู้จักแท็กนี้</div>
          <div className="pump-plate">{session.tag_code}</div>
          <p className="pump-note">
            ระบบไม่มีข้อมูลรถคันนี้ ตรวจว่าผูกแท็กแล้วหรือยังที่หน้าออกแท็ก RFID
            เติมได้ตามดุลพินิจ แต่ระบบยืนยันวงเงินให้ไม่ได้
          </p>
        </>
      ) : (
        <>
          <div className="pump-state">{TITLE[st] ?? st}</div>
          <div className="pump-plate">{session.plate}</div>
          <div className="pump-co">{session.company_name}</div>
          <div className="pump-fig">
            วงเงินใช้ได้ <b>{money(session.available_at_read)}</b> บาท
          </div>
          <div className={'pump-age' + (f.stale ? ' stale' : '')}>ข้อมูลวงเงิน {f.text}</div>
        </>
      )}

      {editable && session.status === 'READING' && (
        <div className="pump-actions">
          {st === 'RED' ? (
            <form action={startFilling}>
              <input type="hidden" name="id" value={session.id} />
              <input type="hidden" name="override" value="true" />
              <input name="override_reason" placeholder="เหตุผลที่ยังให้เติม (บังคับ)" required minLength={3} />
              <button type="submit" className="danger">อนุมัติให้เติม</button>
            </form>
          ) : (
            <form action={startFilling}>
              <input type="hidden" name="id" value={session.id} />
              <button type="submit">เริ่มเติม</button>
            </form>
          )}
          <form action={abandonSession}>
            <input type="hidden" name="id" value={session.id} />
            <button type="submit" className="ghost">ไม่เติม</button>
          </form>
        </div>
      )}

      {editable && session.status === 'FILLING' && (
        <form action={finishFilling} className="pump-finish">
          <input type="hidden" name="id" value={session.id} />
          <div className="row" style={{ gap: 6 }}>
            <input name="litres" placeholder="ลิตร" inputMode="decimal" />
            <input name="amount" placeholder="ยอดเงิน" inputMode="decimal" />
          </div>
          <button type="submit">บันทึกการเติม</button>
        </form>
      )}

      {session.override && (
        <div className="pump-ovr">อนุมัติพิเศษโดย {session.staff} — {session.override_reason}</div>
      )}
    </div>
  );
}

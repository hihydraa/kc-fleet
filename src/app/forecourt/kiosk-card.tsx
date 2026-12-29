'use client';

import { useState } from 'react';
import { startFilling, finishFilling, abandonSession } from './actions';
import Keypad from './keypad';
import type { KioskSession } from './kiosk';

const TITLE: Record<string, string> = {
  GREEN: 'เติมได้', AMBER: 'ใกล้เต็มวงเงิน', RED: 'เกินวงเงิน', UNKNOWN: 'ไม่มีข้อมูลวงเงิน',
};

const baht = (v: number) =>
  v.toLocaleString('th-TH', { maximumFractionDigits: 0 });

/** mm:ss, counting up. Hours only once it has been an hour, which it should not be. */
export function clock(seconds: number) {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const mm = String(m).padStart(h ? 2 : 1, '0');
  return (h ? `${h}:` : '') + `${mm}:${String(r).padStart(2, '0')}`;
}

export default function KioskCard({
  point, session, editable, elapsed,
}: {
  point: { code: string; label: string };
  session: KioskSession | null;
  editable: boolean;
  elapsed: number | null;
}) {
  const [litres, setLitres] = useState('');
  const [amount, setAmount] = useState('');
  const [pad, setPad] = useState<null | 'litres' | 'amount'>(null);

  if (!session) {
    return (
      <div className="kpump idle">
        <div className="kpump-top"><b>{point.code}</b><span>{point.label}</span></div>
        <div className="kpump-wait">ว่าง — รอรถ</div>
      </div>
    );
  }

  const st = session.credit_status_at_read ?? 'UNKNOWN';
  const unknownTag = !session.plate;
  const limit = Number(session.credit_limit ?? 0);
  const left = Number(session.available_at_read ?? 0);
  // The bar draws what the figure beside it names: what is LEFT. Drawing
  // what has been used instead put the picture and the words in opposition -
  // a long green bar meaning "mostly spent" reads as "plenty". So the bar
  // shrinks as the credit does, which is the direction people expect.
  const over = left < 0;
  const remain = limit > 0 ? Math.min(100, Math.max(0, (left / limit) * 100)) : 0;

  return (
    <div className={'kpump ' + st}>
      <div className="kpump-top">
        <b>{point.code}</b><span>{point.label}</span>
        <em>
          {session.status === 'FILLING' ? 'กำลังเติม' : 'รอตัดสินใจ'}
          {elapsed !== null && <> · {clock(elapsed)}</>}
        </em>
      </div>

      {unknownTag ? (
        <>
          <div className="kpump-state">ไม่รู้จักแท็กนี้</div>
          <div className="kpump-plate small">{session.tag_code}</div>
          <p className="kpump-note">ระบบยืนยันวงเงินให้ไม่ได้ ตรวจที่หน้าออกแท็ก RFID</p>
        </>
      ) : (
        <>
          <div className="kpump-state">{TITLE[st] ?? st}</div>
          <div className="kpump-plate">{session.plate}</div>
          <div className="kpump-co">{session.company_name}</div>
          <div className={'kbar' + (over ? ' over' : '')} role="img"
               aria-label={over
                 ? `เกินวงเงิน ${baht(Math.abs(left))} บาท`
                 : `เหลือ ${baht(left)} บาท จากวงเงิน ${baht(limit)} บาท`}>
            <div className="kbar-fill" style={{ width: (over ? 100 : remain) + '%' }} />
          </div>
          <div className="kpump-fig">
            {over
              ? <>เกินวงเงิน <b>{baht(Math.abs(left))}</b></>
              : <>เหลือ <b>{baht(left)}</b>{limit > 0 && <> จาก {baht(limit)}</>}</>}
          </div>
        </>
      )}

      {editable && session.status === 'READING' && (
        <div className="kpump-act">
          {st === 'RED' ? (
            <form action={startFilling}>
              <input type="hidden" name="id" value={session.id} />
              <input type="hidden" name="override" value="true" />
              <input name="override_reason" placeholder="เหตุผลที่ยังให้เติม (บังคับ)"
                     required minLength={3} />
              <button type="submit" className="danger">อนุมัติให้เติม</button>
            </form>
          ) : (
            <form action={startFilling}>
              <input type="hidden" name="id" value={session.id} />
              <button type="submit" className="go">เริ่มเติม</button>
            </form>
          )}
          <form action={abandonSession}>
            <input type="hidden" name="id" value={session.id} />
            <button type="submit" className="ghost">ไม่เติม</button>
          </form>
        </div>
      )}

      {editable && session.status === 'FILLING' && (
        <form action={finishFilling} className="kpump-fin">
          <input type="hidden" name="id" value={session.id} />
          <div className="kfields">
            <button type="button" className={'kfield' + (pad === 'litres' ? ' on' : '')}
                    onClick={() => setPad('litres')}>
              <span>ลิตร</span><b>{litres || '—'}</b>
            </button>
            <button type="button" className={'kfield' + (pad === 'amount' ? ' on' : '')}
                    onClick={() => setPad('amount')}>
              <span>ยอดเงิน</span><b>{amount || '—'}</b>
            </button>
          </div>
          <input type="hidden" name="litres" value={litres} readOnly />
          <input type="hidden" name="amount" value={amount} readOnly />

          {/* แป้นอยู่ใต้ช่องที่กำลังกรอก และอยู่เหนือปุ่มบันทึก ตามลำดับที่มือทำจริง */}
          {pad === 'litres' && (
            <Keypad label="ลิตร" name="_l" value={litres}
                    onChange={setLitres} onClose={() => setPad(null)} />
          )}
          {pad === 'amount' && (
            <Keypad label="ยอดเงิน (บาท)" name="_a" value={amount}
                    onChange={setAmount} onClose={() => setPad(null)} />
          )}

          <button type="submit" className="go">บันทึกการเติม</button>
        </form>
      )}

      {session.override && (
        <div className="kpump-ovr">อนุมัติพิเศษโดย {session.staff}</div>
      )}
    </div>
  );
}

'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import KioskCard from './kiosk-card';

export type KioskSession = {
  id: string; pump_code: string; status: string; plate: string | null;
  company_name: string | null; tag_code: string | null;
  credit_status_at_read: string | null; available_at_read: string | null;
  credit_limit: string | null; override: boolean; staff: string | null;
  started_at: string;
};
type Point = { id: string; code: string; label: string; island: string | null };

const EVERY_MS = 4000;

/**
 * The forecourt screen as the person at the pumps uses it.
 *
 * Three things this has that the office version does not, each because of
 * where it is used rather than how it looks:
 *
 *  - it refreshes itself. A screen that shows a truck only after someone
 *    thinks to reload is not a forecourt screen, and nobody standing beside a
 *    tanker is going to think to reload.
 *  - it says when it last heard from the server. A screen frozen on a stale
 *    reading looks exactly like a screen that is up to date, and acting on
 *    one is worse than having no screen.
 *  - it makes a sound when a vehicle taps, because the attendant is often
 *    not looking at it.
 */
export default function Kiosk({
  points, live, editable,
}: {
  points: Point[];
  live: KioskSession[];
  editable: boolean;
}) {
  const router = useRouter();
  const [now, setNow] = useState<number | null>(null);
  const [lastOk, setLastOk] = useState<number>(() => Date.now());
  const [sound, setSound] = useState(false);
  const known = useRef<Set<string>>(new Set(live.map((s) => s.id)));
  const audio = useRef<AudioContext | null>(null);

  // Clocks start after mount: the server has no idea what time it is where
  // the tablet is, and rendering one on the server guarantees a mismatch.
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    let stop = false;
    const tick = () => {
      if (stop || document.hidden) return;     // a tablet in a drawer need not poll
      router.refresh();
      setLastOk(Date.now());
    };
    const t = setInterval(tick, EVERY_MS);
    const wake = () => { if (!document.hidden) tick(); };
    document.addEventListener('visibilitychange', wake);
    return () => { stop = true; clearInterval(t); document.removeEventListener('visibilitychange', wake); };
  }, [router]);

  // A new session id that was not here a moment ago means a vehicle arrived.
  useEffect(() => {
    const fresh = live.filter((s) => !known.current.has(s.id));
    for (const s of live) known.current.add(s.id);
    if (fresh.length === 0 || !sound || !audio.current) return;
    const ctx = audio.current;
    const at = ctx.currentTime;
    // Two short notes: long enough to hear across a forecourt, short enough
    // not to become the thing everyone switches off.
    for (const [i, hz] of [880, 1320].entries()) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = hz;
      o.connect(g); g.connect(ctx.destination);
      g.gain.setValueAtTime(0.0001, at + i * 0.18);
      g.gain.exponentialRampToValueAtTime(0.25, at + i * 0.18 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, at + i * 0.18 + 0.16);
      o.start(at + i * 0.18); o.stop(at + i * 0.18 + 0.18);
    }
  }, [live, sound]);

  const armSound = () => {
    // Browsers only allow sound after a real tap, so this has to be a button.
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    void ctx.resume();
    audio.current = ctx;
    setSound(true);
  };

  const byPump = new Map(live.map((s) => [s.pump_code, s]));
  const islands = [...new Set(points.map((p) => p.island ?? 'อื่น ๆ'))];
  const stale = now !== null && now - lastOk > EVERY_MS * 4;

  return (
    <div className="kiosk">
      <div className="kiosk-bar">
        <b>จอหน้าลาน</b>
        <span className={'kiosk-live' + (stale ? ' stale' : '')}>
          <i />{stale ? 'ไม่ได้อัปเดต — ตรวจอินเทอร์เน็ต' : 'กำลังอัปเดตอัตโนมัติ'}
        </span>
        {!sound && (
          <button type="button" className="kiosk-snd" onClick={armSound}>
            เปิดเสียงเตือนรถเข้า
          </button>
        )}
        <a href="/forecourt" className="kiosk-exit">ออกจากโหมดเต็มจอ</a>
      </div>

      {islands.map((island) => (
        <section key={island} className="kiosk-island">
          <h2>{island}</h2>
          <div className="kiosk-row">
            {points.filter((p) => (p.island ?? 'อื่น ๆ') === island).map((p) => {
              const s = byPump.get(p.code) ?? null;
              return (
                <KioskCard
                  key={p.id} point={p} session={s} editable={editable}
                  elapsed={s && now !== null
                    ? (now - new Date(s.started_at).getTime()) / 1000
                    : null}
                />
              );
            })}
          </div>
        </section>
      ))}

      {points.length === 0 && (
        <p className="empty">ยังไม่มีหัวจ่าย — ติดตั้งที่หน้า /setup</p>
      )}
    </div>
  );
}
